var channelService = require( "./ChannelService");
var videoService = require("../services/VideoService");
var playerService = require("../services/PlayerService");
var Match = require("../models/matches");
var ObjectId = require('mongodb').ObjectId;
var moment = require('moment');
var fs = require('fs');
var path = require('path');
require('dotenv').config();

const ADDED_PLAYERS_LOG = path.join(__dirname, '..', 'logs', 'added-players.txt');

async function postMatches (matches, channelId, options){
    options = options || {};
    var dryRun = options.dryRun === true;
    var matches = matches.map(match =>{
      try {
        // Normalize player1 and player2 to arrays
        // Some handlers pass arrays (2XKO), others pass objects (GGST, SF6, etc.)
        var team1Players = Array.isArray(match.player1) ? match.player1 : (match.player1 ? [match.player1] : []);
        var team2Players = Array.isArray(match.player2) ? match.player2 : (match.player2 ? [match.player2] : []);
        
        // Filter out null/undefined players and players without IDs
        team1Players = team1Players.filter(player => player && player.id);
        team2Players = team2Players.filter(player => player && player.id);
        
        if (team1Players.length === 0 || team2Players.length === 0) {
          return null; // Will be filtered out later
        }
        
        var matchDoc = new Match({
          VideoUrl: match.videoUrl,
          GameId: match.gameId,
          Team1Players: team1Players.map((player, index) =>{
            try {
              // Handle both characterId (singular) and characterIds (plural)
              var characterId = player.characterId || player.characterIds;
              // Ensure characterIds is always an array
              var characterIds = Array.isArray(characterId) ? characterId : (characterId ? [characterId] : []);
              
              // Filter out null/undefined character IDs
              characterIds = characterIds.filter(id => id != null);
              
              return {
                Slot:index + 1,
                Id: ObjectId(player.id),
                CharacterIds: characterIds.map((id)=> {return ObjectId(id)}),
              }
            } catch (error) {
              console.error('Error processing team1 player:', error, player);
              return null;
            }
          }).filter(p => p !== null), // Remove any null entries
          Team2Players: team2Players.map((player, index) =>{
            try {
              // Handle both characterId (singular) and characterIds (plural)
              var characterId = player.characterId || player.characterIds;
              // Ensure characterIds is always an array
              var characterIds = Array.isArray(characterId) ? characterId : (characterId ? [characterId] : []);
              
              // Filter out null/undefined character IDs
              characterIds = characterIds.filter(id => id != null);
              
              return {
                Slot:index + 1,
                Id: ObjectId(player.id),
                CharacterIds: characterIds.map((id)=> {return ObjectId(id)}),
              }
            } catch (error) {
              console.error('Error processing team2 player:', error, player);
              return null;
            }
          }).filter(p => p !== null), // Remove any null entries
          SubmittedBy: ObjectId(process.env.ADMIN_USER_ID || '6314df6cc141db206893b6a7'),
          UpdatedBy: ObjectId(process.env.ADMIN_USER_ID || '6314df6cc141db206893b6a7'),
        });
        
        // Store PublishedAt (schema field) so the YouTube publish date is
        // persisted on the match document, and pass it through to VideoService.
        if (match.publishedAt) {
          var publishedDate = moment.isMoment(match.publishedAt)
            ? match.publishedAt.toDate()
            : match.publishedAt;
          matchDoc.PublishedAt = publishedDate;
          matchDoc.publishedAt = publishedDate; // kept for VideoService downstream
        }

        // Stash title on the doc (non-schema) so the dry-run log can show
        // human-readable context. Mongoose ignores unknown fields on save.
        if (match.title) {
          matchDoc.__title = match.title;
        }

        return matchDoc;
      } catch (error) {
        console.error('Error processing match:', error, match);
        return null;
      }
    }).filter(match => match !== null) // Remove any null matches

  // Check 2: filter out videos whose URL already exists in the Videos collection
  const candidateUrls = matches.map(m => m.VideoUrl).filter(Boolean);
  const newUrls = await videoService.filterOutExistingUrls(candidateUrls);
  const newUrlSet = new Set(newUrls);
  const beforeDedup = matches.length;
  matches = matches.filter(m => newUrlSet.has(m.VideoUrl));
  const skipped = beforeDedup - matches.length;
  if (skipped > 0) {
    console.log(`Skipping ${skipped} match(es) — video URL already exists in the Videos collection.`);
  }

  matches = matches.filter(match => {
      try {
        // Check if teams have players and valid data
        if (!match || !match.Team1Players || match.Team1Players.length === 0 || 
            !match.Team2Players || match.Team2Players.length === 0) {
          return false;
        }
        
        // Check if first players in each team have valid IDs and character IDs
        var team1Player = match.Team1Players[0];
        var team2Player = match.Team2Players[0];
        
        if (!team1Player || !team2Player) {
          return false;
        }
        
        var hasIds = team1Player.Id && team2Player.Id;
        var hasCharacterIds = team1Player.CharacterIds && team1Player.CharacterIds.length > 0 && 
                             team2Player.CharacterIds && team2Player.CharacterIds.length > 0;
        return hasIds && hasCharacterIds;
      } catch (error) {
        console.error('Error filtering match:', error);
        return false;
      }
    })
    
    if (matches.length === 0) {
      console.log('No valid matches to save after filtering');
      return;
    }
    
    console.log(`✓ Processing ${matches.length} valid matches for channel ${channelId}`);
    matches.sort((a, b) => moment(a.UpdatedBy).diff(moment(b.UpdatedBy)));

    if (dryRun) {
      logDryRun(matches, channelId);
      return;
    }

    // Return the promise so callers can wait for the save. run-ai.js exits once the
    // last channel resolves, which used to cut that channel's save off.
    return withoutSavedMatches(matches).then(sendMatches).then( ()=>{
        return videoService.postVideos(matches, channelId);
      }).then( ()=>{
        // Moving the channel's date forward would skip videos the caller wants retried.
        if (!options.keepChannelDate && matches.length > 0 && matches[matches.length-1].VideoUrl) {
          return channelService.updateChannel(matches[matches.length-1].VideoUrl, channelId);
        }
      }).then(() => {
        console.log('Done...app');
        const newPlayers = playerService.getAndClearNewPlayers();
        // GitHub's checkout has no logs folder, and everything is already saved by now.
        fs.mkdirSync(path.dirname(ADDED_PLAYERS_LOG), { recursive: true });
        const timestamp = moment().format('YYYY-MM-DD HH:mm:ss');
        if (newPlayers.length > 0) {
          console.log(`\n🆕 Newly added players (${newPlayers.length}):`);
          newPlayers.forEach((name, i) => console.log(`   ${i + 1}. ${name}`));
          console.log('');
          const lines = [`[${timestamp}] ${newPlayers.length} new player(s) added:`, ...newPlayers.map((name, i) => `  ${i + 1}. ${name}`), ''].join('\n');
          fs.appendFileSync(ADDED_PLAYERS_LOG, lines);
        } else {
          console.log('ℹ️  No new players added this run.');
          fs.appendFileSync(ADDED_PLAYERS_LOG, `[${timestamp}] No new players added.\n`);
        }
      }).catch((error) => {
        console.error('Error saving matches/videos:', error);
        // run-ai.js asks for the error so the run can end as failed. The other
        // scrapers don't wait for this promise, so for them it stays logged only.
        if (options.throwOnSaveError) throw error;
      })
  }

  // If an earlier run saved matches but failed before saving their videos, those
  // videos still look new. Leave out the matches this importer already added.
  async function withoutSavedMatches(matches){
    const saved = await Match.find({
      VideoUrl: { $in: matches.map(m => m.VideoUrl) },
      SubmittedBy: matches[0].SubmittedBy
    }, { VideoUrl: 1 }).lean();
    const savedUrls = new Set(saved.map(m => m.VideoUrl));
    const unsaved = matches.filter(m => !savedUrls.has(m.VideoUrl));
    if (unsaved.length < matches.length) {
      console.log(`${matches.length - unsaved.length} match(es) were already saved by an earlier run, adding only their videos.`);
    }
    return unsaved;
  }

  function sendMatches(matches){
    if (matches.length === 0) return Promise.resolve();
    console.log(`✓ Saving ${matches.length} matches to database...`)
    return new Promise((resolve, reject) => {
      Match.insertMany(matches, function(error){
        if (error) {
          console.error('Error inserting matches:', error)
          reject(error); 
        } else {
          console.log(`✓ Successfully saved ${matches.length} matches`);
          resolve();
        }
      }); 
    });
  }

  // Pretty-print what postMatches WOULD have inserted, then return without
  // touching Mongo (no Match.insertMany, no Video.insertMany, no Creator
  // updatedAt bump). Note: by the time we get here, any new players have
  // already been auto-created by PlayerService.getPlayerIdByName during ID
  // resolution upstream — that side effect is not reverted.
  function logDryRun(matches, channelId) {
    console.log('');
    console.log(`────────────────────────────────────────────────────────────────`);
    console.log(`DRY RUN — would insert ${matches.length} match(es) for channel ${channelId}`);
    console.log(`(no DB writes performed; Match / Video / Creator are untouched)`);
    console.log(`────────────────────────────────────────────────────────────────`);

    matches.forEach((m, i) => {
      const title = m.__title || '(no title)';
      const url = `https://youtu.be/${m.VideoUrl}`;
      const formatTeam = (team) => team.map(p => {
        const charIds = (p.CharacterIds || []).map(id => id.toString()).join(', ');
        return `player=${p.Id ? p.Id.toString() : 'null'} chars=[${charIds}]`;
      }).join(' | ');

      console.log('');
      console.log(`  [${i + 1}/${matches.length}] ${title}`);
      console.log(`        ${url}`);
      console.log(`        team1: ${formatTeam(m.Team1Players || [])}`);
      console.log(`        team2: ${formatTeam(m.Team2Players || [])}`);
    });

    console.log('');
    console.log(`────────────────────────────────────────────────────────────────`);
    console.log(`DRY RUN complete — ${matches.length} match(es) NOT written.`);
    console.log(`────────────────────────────────────────────────────────────────`);
    console.log('');
  }

  module.exports = { postMatches, sendMatches };
