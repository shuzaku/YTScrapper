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
    id: ObjectId('67fbf54a67f9d18b75c3c4e6'),
    youtubeId:'UCImZV46ny462TWYU31ofzSw',
    name: 'Tekken 8 Replays Channel',
    channelVideos: [],
    updatedAt: null
}

var characterList = null;
var mongoGameId = process.env.T8_GAME_ID;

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
            // Filter out any null/undefined videos and then filter by criteria
            var response = youtubeResponse
                .filter(video => video && video.id && video.snippet && video.snippet.title)
                .filter(video => video.id.kind === "youtube#video" && video.snippet.title.toLowerCase().includes('vs'))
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
        if (channel.updatedAt) {
            mappedVideos = mappedVideos.filter(v => v.publishedAt.isAfter(channel.updatedAt));
        }
        mappedVideos = mappedVideos.filter(v => v.player1.characterId && v.player2.characterId)

        console.log(`adding...${mappedVideos.length} videos` )

        if(mappedVideos.length > 0){
            matchService.postMatches(mappedVideos.reverse(), channel.id);
        }
    }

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

    function getPlayer1Id(title) {
        console.log('getting player 1')
        return new Promise((resolve, reject) => {
            var parenthesisCount = title.split(")").length - 1;

            if(parenthesisCount > 1){
                title = title.slice(title.indexOf('▰ '), title.length);
            } 

            var start = title.indexOf('▰ ') + 2;
            var end = title.indexOf('(') - 1;
            var player1Name = title.slice(start,end);
            player1Name = cleanPlayerName(player1Name);
            if(player1Name && player1Name.trim().length > 0){
                playerService.getPlayerIdByName(player1Name.trim())
                    .then(id => {
                        resolve(id)
                    })
                    .catch(err => {
                        console.log(`Failed to get player1 ID for name: "${player1Name}"`);
                        resolve(null);
                    });
            } else {
                resolve(null)
            }

        });
    };

    function getPlayer2Id(title) {
        console.log('getting player 2')
        return new Promise((resolve, reject) => {
            var start =  1;
            var end = (title.indexOf('(')) - 1;
            var player2Name = title.slice(start,end);
            player2Name = cleanPlayerName(player2Name);
            if(player2Name && player2Name.trim().length > 0){
                playerService.getPlayerIdByName(player2Name.trim())
                    .then(id => {
                        resolve(id)
                    })
                    .catch(err => {
                        console.log(`Failed to get player2 ID for name: "${player2Name}"`);
                        resolve(null);
                    });
            } else {
                resolve(null)
            }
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

