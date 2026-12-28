// Generic AI-powered replay-channel handler.
//
// Drop-in replacement for the per-channel string-parsing handlers (e.g.
// `sf6-high-level-replays.js`, `best-of-2xko-replays.js`). Instead of writing
// regex/index-of logic for every new channel, you pass a config and an LLM
// extracts player names + characters from each title.
//
// Usage:
//
//   const ObjectId = require('mongodb').ObjectId;
//   const createAiHandler = require('./handler/ai-replay-channel');
//
//   const myHandler = createAiHandler({
//     id: ObjectId('...'),                          // Mongo Creator _id
//     youtubeId: 'UCxxxxx',
//     name: 'Some Channel',
//     gameId: process.env.SF6_GAME_ID,              // env var that holds the Mongo Game _id
//     channelHint: 'Player 1 always appears right after the ▰ symbol.', // optional
//     dryRun: true,                                 // optional — preview only, no DB writes
//   });
//
//   myHandler();   // call from src/app.js
//
// Then add the handler to `src/app.js` like the existing ones.

var ObjectId = require('mongodb').ObjectId;
var moment = require('moment');

var characterService = require('../services/CharacterService');
var playerService = require('../services/PlayerService');
var channelService = require('../services/ChannelService');
var youtubeService = require('../services/YoutubeService');
var matchService = require('../services/MatchService');
var videoService = require('../services/VideoService');
var aiTitleParser = require('../services/AiTitleParserService');
require('dotenv').config();

// Title keywords that indicate non-match content — skip AI parsing for these.
const NON_MATCH_TITLE_KEYWORDS = [
  'combo', 'tutorial', 'tier list', 'montage', 'guide', 'trailer',
  'preview', 'review', 'highlights', 'podcast', 'reaction', 'breakdown'
];

function looksLikeMatchTitle(title) {
  if (!title || typeof title !== 'string') return false;
  var lower = title.toLowerCase();
  // Same heuristic as the bespoke handlers — almost all replay channels use "vs"
  if (!lower.includes('vs')) return false;
  for (var i = 0; i < NON_MATCH_TITLE_KEYWORDS.length; i++) {
    if (lower.includes(NON_MATCH_TITLE_KEYWORDS[i])) return false;
  }
  return true;
}

function createAiHandler(config) {
  if (!config || !config.id || !config.youtubeId || !config.gameId) {
    throw new Error('createAiHandler requires { id, youtubeId, gameId } at minimum');
  }

  var channel = {
    id: config.id,
    youtubeId: config.youtubeId,
    name: config.name || config.youtubeId,
    channelVideos: [],
    updatedAt: null
  };

  var mongoGameId = config.gameId;
  var channelHint = config.channelHint || null;
  var dryRun = config.dryRun === true;

  // Returns a Promise that resolves when all DB writes for this channel are
  // done (or when the channel has nothing new to process). This allows the
  // caller to await each channel sequentially, preventing all channels from
  // flooding the AI API at the same time. Whatever could be read is saved
  // first; then this rejects if anything went wrong, so run-ai.js can carry on
  // and still end the run as failed.
  return async function run() {
    var youtubeErrors = [];
    var titleErrors = [];
    var playerErrors = [];

    function throwIfIncomplete() {
      var problems = [];
      if (youtubeErrors.length > 0) problems.push(`${youtubeErrors.length} YouTube request(s) failed: ${youtubeErrors.join('; ')}`);
      if (titleErrors.length > 0) problems.push(`${titleErrors.length} title(s) could not be read by the AI: ${titleErrors.slice(0, 3).join('; ')}`);
      if (playerErrors.length > 0) problems.push(`${playerErrors.length} player(s) or video(s) could not be looked up or saved: ${playerErrors.join('; ')}`);
      if (problems.length > 0) throw new Error(problems.join(' | '));
    }

    try {
      var allCharacters = await characterService.getCharacters(mongoGameId);
      var characterList = allCharacters.filter(c => c.GameId === mongoGameId);
      var characterNames = characterList.map(c => c.Name);

      var lastUpdatedAt = await channelService.getLastUpdatedAt(channel.youtubeId);
      channel.updatedAt = lastUpdatedAt ? moment(lastUpdatedAt) : null;

      var youtubeResponse = await youtubeService.getVideos(channel, youtubeErrors);
      if (!Array.isArray(youtubeResponse) || youtubeResponse.length === 0) {
        console.log(`[${channel.name}] No videos returned from YouTube.`);
        throwIfIncomplete();
        return;
      }

      // Pre-filter: drop non-video items, drop videos older than the last
      // run, drop titles that don't look like match replays. This avoids
      // paying for an LLM call on stuff we'd discard anyway.
      var skippedByTitle = 0;
      var candidates = youtubeResponse.filter(v => {
        if (!v || !v.id || v.id.kind !== 'youtube#video') return false;
        if (!v.snippet || !v.snippet.title) return false;
        if (channel.updatedAt && moment(v.snippet.publishedAt).isSameOrBefore(channel.updatedAt)) {
          return false;
        }
        if (!looksLikeMatchTitle(v.snippet.title)) {
          skippedByTitle++;
          return false;
        }
        return true;
      });

      if (skippedByTitle > 0) {
        console.log(`[${channel.name}] Skipping ${skippedByTitle} title(s) without "vs" or with non-match keywords.`);
      }

      // Skip videos whose URL is already in the Videos collection — no need
      // to re-parse titles we already ingested (e.g. from bespoke handlers).
      if (candidates.length > 0) {
        var videoIds = candidates.map(v => v.id.videoId);
        var newVideoIds = await videoService.filterOutExistingUrls(videoIds);
        var newIdSet = new Set(newVideoIds);
        var beforeDbFilter = candidates.length;
        candidates = candidates.filter(v => newIdSet.has(v.id.videoId));
        var skippedExisting = beforeDbFilter - candidates.length;
        if (skippedExisting > 0) {
          console.log(`[${channel.name}] Skipping ${skippedExisting} video(s) already in DB.`);
        }
      }

      if (candidates.length === 0) {
        console.log(`[${channel.name}] No new match videos to parse.`);
        throwIfIncomplete();
        return;
      }

      console.log(`[${channel.name}] Sending ${candidates.length} title(s) to AI for parsing…`);

      var parseInputs = candidates.map(v => ({
        title: v.snippet.title,
        description: v.snippet.description,
        characterNames: characterNames,
        channelHint: channelHint,
        cacheKey: `${mongoGameId}::${v.id.videoId}`
      }));

      var parseResults = await aiTitleParser.parseTitlesBatch(parseInputs, titleErrors);

      var mappedVideos = await Promise.all(candidates.map(async (video, i) => {
        try {
          var parsed = parseResults[i];
          if (!parsed || parsed.isMatchVideo !== true) return null;
          if (!Array.isArray(parsed.team1) || parsed.team1.length === 0) return null;
          if (!Array.isArray(parsed.team2) || parsed.team2.length === 0) return null;

          var team1 = await resolveTeam(parsed.team1, characterList, mongoGameId, playerErrors);
          var team2 = await resolveTeam(parsed.team2, characterList, mongoGameId, playerErrors);

          if (team1.length === 0 || team2.length === 0) return null;

          return {
            id: video.id.videoId,
            title: video.snippet.title,
            player1: team1,
            player2: team2,
            videoUrl: video.id.videoId,
            gameId: ObjectId(mongoGameId),
            publishedAt: moment(video.snippet.publishedAt),
            // Kept around only for human-readable dry-run logging — these
            // are the AI's raw extracted strings, not resolved DB values.
            __aiPreview: {
              team1: parsed.team1,
              team2: parsed.team2
            }
          };
        } catch (err) {
          console.error(`[${channel.name}] Error processing video ${video.id.videoId}:`, err.message);
          playerErrors.push(`${video.snippet.title} (${err.message})`);
          return null;
        }
      }));

      mappedVideos = mappedVideos.filter(v => v !== null);

      // Belt-and-suspenders: ensure both teams have at least one resolved
      // player with at least one resolved character (matches the validity
      // check the existing handlers perform).
      mappedVideos = mappedVideos.filter(v =>
        v.player1[0] && v.player1[0].id && Array.isArray(v.player1[0].characterIds) && v.player1[0].characterIds.length > 0 &&
        v.player2[0] && v.player2[0].id && Array.isArray(v.player2[0].characterIds) && v.player2[0].characterIds.length > 0
      );

      console.log(`[${channel.name}] adding...${mappedVideos.length} videos`);

      if (mappedVideos.length > 0) {
        if (dryRun) {
          logAiPreview(channel.name, mappedVideos);
        }
        // Videos older than the channel's date are skipped, so leave the date alone
        // when something was missed and the next run will try it again.
        var missedSome = youtubeErrors.length + titleErrors.length + playerErrors.length > 0;
        await matchService.postMatches(mappedVideos.reverse(), channel.id, { dryRun: dryRun, throwOnSaveError: true, keepChannelDate: missedSome });
      }

      throwIfIncomplete();
    } catch (err) {
      console.error(`[${channel.name}] Error in AI handler:`, err);
      throw err;
    }
  };
}

// Pretty-print the AI's raw extraction so a human can compare it against the
// video title before any DB writes. Player/character resolution may have
// dropped some entries; this shows what the LLM said BEFORE that filtering,
// which is what you actually want to evaluate parser quality.
function logAiPreview(channelName, mappedVideos) {
  console.log('');
  console.log(`════════════════════════════════════════════════════════════════`);
  console.log(`AI PARSER PREVIEW — ${channelName} (${mappedVideos.length} match[es])`);
  console.log(`════════════════════════════════════════════════════════════════`);
  mappedVideos.forEach((v, i) => {
    var preview = v.__aiPreview || { team1: [], team2: [] };
    var fmt = (team) => team.map(p => `${p.name} (${(p.characters || []).join(', ')})`).join(' + ');
    console.log('');
    console.log(`  [${i + 1}/${mappedVideos.length}] ${v.title}`);
    console.log(`        https://youtu.be/${v.videoUrl}`);
    console.log(`        AI team1: ${fmt(preview.team1) || '(empty)'}`);
    console.log(`        AI team2: ${fmt(preview.team2) || '(empty)'}`);
  });
  console.log('');
}

// Resolve an array of LLM-extracted players into the {id, characterIds} shape
// MatchService expects. Players whose names fail PlayerService validation are
// dropped, which causes MatchService.postMatches to skip the whole match.
async function resolveTeam(parsedPlayers, characterList, mongoGameId, playerErrors) {
  var resolved = [];
  for (var p of parsedPlayers) {
    if (!p || !p.name) continue;
    try {
      var playerId = await playerService.getPlayerIdByName(p.name.trim());
      if (!playerId) continue;

      var characterIds = [];
      if (Array.isArray(p.characters)) {
        for (var charName of p.characters) {
          if (!charName) continue;
          var ids = characterService.getCharacterIdByName(charName, characterList, mongoGameId);
          if (Array.isArray(ids)) {
            ids.forEach(id => { if (id) characterIds.push(id); });
          } else if (ids) {
            characterIds.push(ids);
          }
        }
      }

      // De-dupe character IDs (an LLM might return "Cammy" + "cammy")
      var seen = new Set();
      characterIds = characterIds.filter(id => {
        var key = id.toString();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      resolved.push({ id: playerId, characterIds: characterIds });
    } catch (err) {
      console.error('Error resolving player:', p && p.name, err.message);
      playerErrors.push(`${p.name} (${err.message})`);
    }
  }
  return resolved;
}

module.exports = createAiHandler;
