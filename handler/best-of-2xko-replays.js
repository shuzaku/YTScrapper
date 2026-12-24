//controllers
var ObjectId = require('mongodb').ObjectId;
var moment = require('moment'); // require

var characterService = require( "../services/CharacterService");
var playerService = require( "../services/PlayerService");
var channelService = require( "../services/ChannelService");
var youtubeService = require( "../services/YoutubeService");
var matchService = require( "../services/MatchService");
require('dotenv').config();

var channel = {
    id: ObjectId('68ccb86ba764a3da7078a3f8'),
    youtubeId:'UCdppkT52RXi-pGvyibNIXNw',
    name: '2XKO Pro Replays',
    channelVideos: [],
    updatedAt: null
}

var characterList = null;
var mongoGameId = process.env["2XKO_GAME_ID"];

    function run(){
        characterService.getCharacters(mongoGameId).then((response)=> {
            characterList = response;
            characterList = characterList.filter(character => character.GameId === mongoGameId);

            channelService.getLastUpdatedAt(channel.youtubeId).then(updatedAt => {
                channel.updatedAt = updatedAt ? moment(updatedAt) : null;
                return youtubeService.getVideos(channel);
            }).then((response)=> {
                mapVideos(response).catch(error => {
                    console.error('Error mapping videos:', error);
                });
            }).catch(error => {
                console.error('Error in run function:', error);
            });
        }).catch(error => {
            console.error('Error getting characters:', error);
        });
    };

    async function mapVideos(youtubeResponse) {
        try {
            var response = youtubeResponse.filter(video => video.id.kind === "youtube#video" && video.snippet.title.toLowerCase().includes('vs'))
            var mappedVideos = await Promise.all(response.map(async video => {
                try {
                    var lowerCaseTitle =  video.snippet.title.toLowerCase();
                    var team1 = await getTeam1(lowerCaseTitle.split("vs")[0]);
                    var team2 = await getTeam2(lowerCaseTitle.split("vs")[1]);
                    return {
                        id: video.id.videoId,
                        title: video.snippet.title,
                        player1: team1,
                        player2: team2,
                        videoUrl: video.id.videoId,
                        gameId: ObjectId(mongoGameId),
                        publishedAt: moment(video.snippet.publishedAt)
                    }
                } catch (error) {
                    console.error(`Error processing video ${video.id.videoId}:`, error);
                    return null;
                }
            }));
            // Filter out null results from failed video processing
            mappedVideos = mappedVideos.filter(v => v !== null);
            filterVideos(mappedVideos);
        } catch (error) {
            console.error('Error in mapVideos:', error);
        }
    };

    function filterVideos(mappedVideos){
        if (channel.updatedAt) {
            mappedVideos = mappedVideos.filter(v => v.publishedAt.isAfter(channel.updatedAt));
        }
        mappedVideos = mappedVideos.filter(v => {
            // Safely check if player1 and player2 arrays exist and have elements with characterIds
            return v.player1 && 
                   Array.isArray(v.player1) && 
                   v.player1.length > 0 && 
                   v.player1[0] && 
                   v.player1[0].characterIds &&
                   v.player2 && 
                   Array.isArray(v.player2) && 
                   v.player2.length > 0 && 
                   v.player2[0] && 
                   v.player2[0].characterIds;
        });

        console.log(`adding...${mappedVideos.length} videos` )

        if(mappedVideos.length > 0){
            matchService.postMatches(mappedVideos.reverse(), channel.id);
        }
    };

    function getPlayer1CharacterIds(title){
            // Extract character name(s) from parentheses (e.g., "Char1 & Char2" or just "Char1")
            // Returns an array of character IDs - supports multiple characters per player
            if (title == null || typeof title !== 'string') return [];
            var idxOpen = title.indexOf('(');
            var idxClose = title.indexOf(')');
            if (idxOpen === -1 || idxClose === -1) return [];
            var character1Name = title.slice(idxOpen + 1, idxClose);
            var characterIds = characterService.getCharacterIdByName(character1Name, characterList, mongoGameId);
            return characterIds || [];
    };

    function getPlayer2CharacterIds(title){
            // Extract character name(s) from parentheses (e.g., "Char1 & Char2" or just "Char1")
            // Returns an array of character IDs - supports multiple characters per player
            if (title == null || typeof title !== 'string') return [];
            var idxOpen = title.indexOf('(');
            var idxClose = title.indexOf(')');
            if (idxOpen === -1 || idxClose === -1) return [];
            var character2Name = title.slice(idxOpen + 1, idxClose);
            var characterIds = characterService.getCharacterIdByName(character2Name, characterList, mongoGameId);
            return characterIds || [];
    };

    // Clean player name by removing team names (e.g., "team |") and region emojis
    function cleanPlayerName(name) {
        if (!name) return name;
        // Remove team name (everything before and including "|")
        var cleaned = name;
        var pipeIndex = cleaned.indexOf('|');
        if (pipeIndex !== -1) {
            cleaned = cleaned.substring(pipeIndex + 1);
        }
        // Remove region emojis/flags (Unicode flag emojis are pairs of regional indicator symbols)
        cleaned = cleaned.replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, ''); // Flag emojis
        return cleaned.trim();
    }

    function getTeam1(title){
        return new Promise((resolve, reject) => {
            var start = title.indexOf('▰') + 1;
            var end = title.indexOf('(') - 1;
            var team1Player1Name = title.slice(start,end);
            var team1 = [];
            var team1Player2Name = null;
            var team1Player2Split = null

            // Clean the full name first (remove team names and emojis from the whole string)
            team1Player1Name = cleanPlayerName(team1Player1Name);
            
            // Handle multiple players separated by " - " (e.g., "riot polkadot - bobateamo")
            if(team1Player1Name.includes(' - ')){
                var parts = team1Player1Name.split(' - ');
                team1Player1Name = parts[0].trim();
                team1Player2Name = parts[1].trim();
            } else if(team1Player1Name.includes('-')){
                // Fallback for dash without spaces (e.g., "reiyogi-raiyoko" or "inzem- sonicfox")
                var parts = team1Player1Name.split('-');
                team1Player1Name = parts[0].trim();
                team1Player2Name = parts.slice(1).join('-').trim();
            } else if(title.includes('&amp;')){
                team1Player2Split = title.split('&amp;')[1];
                var team1Player2Start = 0;
                var team1Player2End = team1Player2Split.indexOf('(') - 1;
                team1Player2Name = team1Player2Split.slice(team1Player2Start, team1Player2End);
                team1Player2Name = cleanPlayerName(team1Player2Name);
            }

            if(team1Player1Name){
                playerService.getPlayerIdByName(team1Player1Name.trim())
                    .then(playerId => {
                        // characterIds is an array - can contain multiple characters for a single player
                        var characterIds = getPlayer1CharacterIds(title);
                        team1.push({id: playerId, characterIds: characterIds});
                        if(team1Player2Name){
                            playerService.getPlayerIdByName(team1Player2Name.trim())
                                .then(playerId2 => {
                                    var characterIds2 = getPlayer1CharacterIds(team1Player2Split);
                                    team1.push({id: playerId2, characterIds: characterIds2});
                                    resolve(team1);
                            })
                            .catch(reject);
                        } else {
                            resolve(team1);
                        }
                    })
                    .catch(reject);
            } else {
                resolve([]); // Always resolve, even if empty
            }
        });
    }

    function getTeam2(title){
        return new Promise((resolve, reject) => {
            var start = 0;
            var end = title.indexOf('(') - 1;
            var team2Player1Name = title.slice(start,end);
            var team2 = [];
            var team2Player2Name = null;
            var team2Player2Split = null

            // Clean the full name first (remove team names and emojis from the whole string)
            team2Player1Name = cleanPlayerName(team2Player1Name);
            
            // Handle multiple players separated by " - " (e.g., "levishoto - dizzymx")
            if(team2Player1Name.includes(' - ')){
                var parts = team2Player1Name.split(' - ');
                team2Player1Name = parts[0].trim();
                team2Player2Name = parts[1].trim();
            } else if(team2Player1Name.includes('-')){
                // Fallback for dash without spaces (e.g., "reiyogi-raiyoko" or "inzem- sonicfox")
                var parts = team2Player1Name.split('-');
                team2Player1Name = parts[0].trim();
                team2Player2Name = parts.slice(1).join('-').trim();
            } else if(title.includes('&amp;')){
                team2Player2Split = title.split('&amp;')[1];
                var team2Player2Start = 0;
                var team2Player2End = team2Player2Split.indexOf('(') - 1;
                team2Player2Name = team2Player2Split.slice(team2Player2Start, team2Player2End);
                team2Player2Name = cleanPlayerName(team2Player2Name);
            }

            if(team2Player1Name){
                playerService.getPlayerIdByName(team2Player1Name.trim())
                    .then(playerId => {
                        // characterIds is an array - can contain multiple characters for a single player
                        var characterIds = getPlayer2CharacterIds(title);
                        team2.push({id: playerId, characterIds: characterIds});
                        if(team2Player2Name){
                            playerService.getPlayerIdByName(team2Player2Name.trim())
                                .then(playerId2 => {
                                    var characterIds2 = getPlayer2CharacterIds(team2Player2Split);
                                    team2.push({id: playerId2, characterIds: characterIds2});
                                    resolve(team2);
                            })
                            .catch(reject);
                        } else {
                            resolve(team2);
                        }
                    })
                    .catch(reject);
            } else {
                resolve([]); // Always resolve, even if empty
            }

        });
    };
    

    module.exports = run

// app.listen(process.env.PORT || 80);

