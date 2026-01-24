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
    id: ObjectId('624e496f93693c3e2cfbc8ab'),
    youtubeId:'UC9yCvz0M2Fzcn6d3gb0v2dA',
    handle: '@GGHighLevel',
    name: 'GGST: High Level Gameplay',
    channelVideos: [],
    updatedAt: null
}

var characterList = null;
var mongoGameId = process.env.GGST_GAME_ID;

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
    }

    async function mapVideos(youtubeResponse) {
        try {
            // YoutubeService returns an array directly, not an object with items
            if (!youtubeResponse || !Array.isArray(youtubeResponse)) {
                console.log(`[${channel.name}] No videos found or invalid response structure`);
                return;
            }
            console.log(`[${channel.name}] Found ${youtubeResponse.length} total videos from YouTube`);
            // Filter out any null/undefined videos and then filter by criteria
            var response = youtubeResponse
                .filter(video => video && video.id && video.snippet && video.snippet.title)
                .filter(video => video.id.kind === "youtube#video" && video.snippet.title.toLowerCase().includes('vs'))
            console.log(`[${channel.name}] Filtered to ${response.length} videos containing 'vs'`);
            var mappedVideos = await Promise.all(response.map(async video => {
                try {
                    var lowerCaseTitle =  video.snippet.title.toLowerCase();
                    return {
                        id: video.id.videoId,
                        title: video.snippet.title,
                        player1: {
                            id: await getPlayer1Id(lowerCaseTitle.split("vs")[0]),
                            characterId: getPlayer1CharacterId(lowerCaseTitle.split("vs")[0]),
                        },
                        player2: {
                            id: await getPlayer2Id(lowerCaseTitle.split("vs")[1]),
                            characterId: getPlayer2CharacterId(lowerCaseTitle.split("vs")[1]),
                        },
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
        console.log(`[${channel.name}] Processing ${mappedVideos.length} mapped videos`);
        if (channel.updatedAt) {
            var beforeDateFilter = mappedVideos.length;
            mappedVideos = mappedVideos.filter(v => v.publishedAt.isAfter(channel.updatedAt));
            console.log(`[${channel.name}] After date filter: ${mappedVideos.length} videos (filtered out ${beforeDateFilter - mappedVideos.length})`);
        }
        var beforeCharFilter = mappedVideos.length;
        mappedVideos = mappedVideos.filter(v => v.player1 && v.player1.characterId && v.player2 && v.player2.characterId);
        console.log(`[${channel.name}] After character filter: ${mappedVideos.length} videos (filtered out ${beforeCharFilter - mappedVideos.length})`);
        
        // Also filter out videos with null player IDs
        var beforePlayerFilter = mappedVideos.length;
        mappedVideos = mappedVideos.filter(v => v.player1 && v.player1.id && v.player2 && v.player2.id);
        console.log(`[${channel.name}] After player ID filter: ${mappedVideos.length} videos (filtered out ${beforePlayerFilter - mappedVideos.length})`);
        
        console.log(`[${channel.name}] ✓ Adding ${mappedVideos.length} videos to database`);

        if(mappedVideos.length > 0){
            matchService.postMatches(mappedVideos.reverse(), channel.id);
        } else {
            console.log(`[${channel.name}] No valid videos to add after all filters`);
        }
    }

    function getPlayer1Id(title) {
        return new Promise((resolve, reject) => {
            var start = title.indexOf('▰') + 2;
            var end = (title.indexOf('(') - 1);
            var player1Name = title.slice(start,end);

            if (!player1Name || player1Name.trim().length === 0) {
                return resolve(null);
            }

            playerService.getPlayerIdByName(player1Name.trim()).then(id => {
                resolve(id)
            })
            .catch(err => {
                console.log(`Failed to get player1 ID for name: "${player1Name}"`);
                resolve(null);
            });

        });
    };

    function getPlayer2Id(title) {
        return new Promise((resolve, reject) => {
            var end = (title.indexOf('(') - 1);
            var player2Name = title.slice(1 , end);

            if (!player2Name || player2Name.trim().length === 0) {
                return resolve(null);
            }

            playerService.getPlayerIdByName(player2Name.trim()).then(id => {
                resolve(id)
            })
            .catch(err => {
                console.log(`Failed to get player2 ID for name: "${player2Name}"`);
                resolve(null);
            });
        });
    };

    function getPlayer1CharacterId(title){
        var start = title.indexOf('(')+1
        var end = title.indexOf(')');
        var characterName = title.slice(start,end);
        
        var characterId = characterService.getCharacterIdByName(characterName, characterList, mongoGameId)

        return characterId;

    }

    function getPlayer2CharacterId(title){
        var start = title.indexOf('(') + 1
        var end = title.indexOf(')');
        var characterName = title.slice(start,end);
        var characterId = characterService.getCharacterIdByName(characterName, characterList, mongoGameId)

        return characterId;
    }

    module.exports = run

// app.listen(process.env.PORT || 80);   

