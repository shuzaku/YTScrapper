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
    id: ObjectId('6524dfb44a76ec1e525ff4e9'),
    youtubeId:'UCVdCsvc0Mp4wJieMD0tvRoQ',
    name: 'Stremphoenix',
    channelVideos: [],
    updatedAt: null
}

var characterList = null;
var mongoGameId = process.env.GAME_ID;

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
                console.log('No videos found or invalid response structure');
                return;
            }
            var response = youtubeResponse.filter(video => video.id.kind === "youtube#video" && video.snippet.title.toLowerCase().includes('vs'))
            var mappedVideos = await Promise.all(response.map(async video => {
                try {
                    var pipeIndex = video.snippet.title.indexOf('|');
                    var lowerCaseTitle = pipeIndex !== -1 
                        ? video.snippet.title.toLowerCase().slice(pipeIndex, video.snippet.title.length)
                        : video.snippet.title.toLowerCase();
                    
                    var titleParts = lowerCaseTitle.split("vs");
                    var player1Title = titleParts[0] || '';
                    var player2Title = titleParts[1] || '';

                    return {
                        id: video.id.videoId,
                        title: video.snippet.title,
                        player1: {
                            id: await getPlayer1Id(player1Title),
                            characterId: getPlayer1CharacterId(player1Title),
                        },
                        player2: {
                            id: await getPlayer2Id(player2Title),
                            characterId: getPlayer2CharacterId(player2Title),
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
        if (channel.updatedAt) {
            mappedVideos = mappedVideos.filter(v => v.publishedAt.isAfter(channel.updatedAt));
        }
        mappedVideos = mappedVideos.filter(v => v.player1.characterId && v.player2.characterId && v.player1.id && v.player2.id)

        console.log(`adding...${mappedVideos.length} videos` )

        if(mappedVideos.length > 0){
            matchService.postMatches(mappedVideos.reverse(), channel.id);
        }
    }

    function getPlayer1Id(title) {
        return new Promise((resolve, reject) => {
            // Validate title parameter
            if (!title || typeof title !== 'string') {
                return resolve(null);
            }

            var start = 2;
            if(title.includes('✨')){
                var sparkleIndex = title.indexOf('✨');
                if (sparkleIndex !== -1) {
                    start = sparkleIndex + 1;
                }
            }
            var end = title.indexOf('[');
            if (end === -1) {
                return resolve(null);
            }
            end = end - 1;
            var player1Name = title.slice(start, end);

            if (!player1Name || player1Name.trim().length === 0) {
                return resolve(null);
            }

            playerService.getPlayerIdByName(player1Name.trim())
                .then(id => {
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
            // Validate title parameter
            if (!title || typeof title !== 'string') {
                return resolve(null);
            }

            var start = 1;
            var end = title.indexOf('[');
            if (end === -1) {
                return resolve(null);
            }
            end = end - 1;
            var player2Name = title.slice(start, end);

            if (!player2Name || player2Name.trim().length === 0) {
                return resolve(null);
            }

            playerService.getPlayerIdByName(player2Name.trim())
                .then(id => {
                    resolve(id)
                })
                .catch(err => {
                    console.log(`Failed to get player2 ID for name: "${player2Name}"`);
                    resolve(null);
                });
        });
    };

    function getPlayer1CharacterId(title){
        if (!title || typeof title !== 'string') {
            return null;
        }

        var start = (title.indexOf('[')) + 1;
        var end = (title.indexOf(']'));
        if (start === 0 || end === -1) {
            return null;
        }
        var substring = title.substring(start,end);

        if (substring.toLowerCase().includes('ranked')){
            start = title.toLowerCase().indexOf('ranked') + 7
        }

        var character1Name = title.slice(start,end);
        var characterId = characterService.getCharacterIdByName(character1Name, characterList)

        return characterId;

    }

    function getPlayer2CharacterId(title){
        if (!title || typeof title !== 'string') {
            return null;
        }

        var start = (title.indexOf('[')) + 1;
        var end = (title.indexOf(']'));
        if (start === 0 || end === -1) {
            return null;
        }
        var substring = title.substring(start,end);
        
        if (substring.toLowerCase().includes('ranked')){
            start = title.toLowerCase().indexOf('ranked') + 7
        }

        var character2Name = title.slice(start,end);
        var characterId = characterService.getCharacterIdByName(character2Name, characterList)

        return characterId;

    }

    module.exports = run

// app.listen(process.env.PORT || 80);   

