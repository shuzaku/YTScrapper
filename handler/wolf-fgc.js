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
    id: ObjectId('6806562e7f6d57451ab69667'),
    youtubeId:'UC38zYum58FDDifYjjWArZ6w',
    name: 'Wolf FGC',
    channelVideos: [],
    updatedAt: null
}

var characterList = null;
var mongoGameId = process.env.GAME_ID;

// Function to remove all emojis from text
function removeEmojis(text) {
    // Regular expression to match emojis and other symbols
    // This covers most Unicode emoji ranges
    return text.replace(/[\u{1F600}-\u{1F64F}]|[\u{1F300}-\u{1F5FF}]|[\u{1F680}-\u{1F6FF}]|[\u{1F1E0}-\u{1F1FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F900}-\u{1F9FF}]|[\u{1F018}-\u{1F0F5}]|[\u{1F200}-\u{1F2FF}]|[\u{1FA70}-\u{1FAFF}]|[\u{1F004}]|[\u{1F0CF}]|[\u{1F170}-\u{1F251}]/gu, '');
}

    function run(){
        characterService.getCharacters(mongoGameId).then((response)=> {
            characterList = response;
            characterList = characterList.filter(character => character.GameId === mongoGameId);

            channelService.getLastUpdatedAt(channel.youtubeId).then(updatedAt => {
                channel.updatedAt = updatedAt ? updatedAt : null;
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
            var response = youtubeResponse.filter(video => video.id.kind === "youtube#video" && video.snippet.title.toLowerCase().includes('vs') && video.snippet.title.toLowerCase().includes('ff:cotw'))
            var mappedVideos = await Promise.all(response.map(async video => {
                try {
                    var cleanTitle = removeEmojis(video.snippet.title);
                    var lowerCaseTitle = cleanTitle.toLowerCase();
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
        if (channel.updatedAt) {
            mappedVideos = mappedVideos.filter(v => v.publishedAt.isAfter(channel.updatedAt));
        }
        mappedVideos = mappedVideos.filter(v => v.player1.characterId && v.player2.characterId)
        console.log(`adding...${mappedVideos.length} videos` )

        if(mappedVideos.length > 0){
            matchService.postMatches(mappedVideos.reverse(), channel.id);
        }
    }

    function getPlayer1Id(title) {
        return new Promise((resolve, reject) => {
            // Title is already cleaned of emojis, so we can parse it directly
            var start = title.indexOf('ff:cotw') + 7;
            var end = title.indexOf('(') - 1;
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
            // Title is already cleaned of emojis, so we can parse it directly
            var start = 0;
            var end = (title.indexOf('(')) - 1;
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
        var start = (title.indexOf('(')) + 1;
        var end = (title.indexOf(')'));
        var substring = title.substring(start,end);

        if (substring.toLowerCase().includes('ranked')){
            start = title.toLowerCase().indexOf('ranked') + 7
        }

        var character1Name = title.slice(start,end);
        var characterId = characterService.getCharacterIdByName(character1Name, characterList, mongoGameId)

        return characterId;
    }

    function getPlayer2CharacterId(title){
        var start = (title.indexOf('(')) + 1;
        var end = (title.indexOf(')'));
        var substring = title.substring(start,end);
        
        if (substring.toLowerCase().includes('ranked')){
            start = title.toLowerCase().indexOf('ranked') + 7
        }

        var character2Name = title.slice(start,end);
        var characterId = characterService.getCharacterIdByName(character2Name, characterList, mongoGameId)

        return characterId;
    }

    module.exports = run

// app.listen(process.env.PORT || 80);   

