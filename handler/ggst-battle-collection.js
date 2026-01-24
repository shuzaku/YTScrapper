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
    id: ObjectId('6397febaebbedd0023fdca95'),
    youtubeId:'UCu8olUM72Dagi8E_BoJmPrQ',
    handle: '@ggstbattlecollection3824',
    name: 'GGST Battle Collection',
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
                console.log('No videos found or invalid response structure');
                return;
            }
            var response = youtubeResponse.filter(video => video.id.kind === "youtube#video" && video.snippet.title.toLowerCase().includes('vs'))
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

    function getPlayer1Id(title) {
        return new Promise((resolve, reject) => {
            var start = title.indexOf('[') + 1;
            var end = (title.indexOf(']'));
            var player1Name = title.slice(start,end);
            if(player1Name.includes('/')){
                player1Name = player1Name.trim().split('/');
                player1Name = player1Name[0].trim();
            }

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
            var start = title.indexOf('[') + 1;
            var end = (title.indexOf(']'));
            var player2Name = title.slice(start,end);
            if(player2Name.includes('/')){
                player2Name = player2Name.trim().split('/');
                player2Name = player2Name[0].trim();
            }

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
        var indexOfFirstSlash = title.indexOf('/');
        var indexOfFirstBracket = title.indexOf('】');
        var newTitle = title.split('');
        newTitle[indexOfFirstSlash] = ' / ';
        newTitle[indexOfFirstBracket] = '】 ';
        newTitle = newTitle.join('');
        var splitTitle = newTitle.split(' ').filter(t=>t !=='');
        var indexOfSlash = splitTitle.indexOf('/');
        var name1 = splitTitle[indexOfSlash -1];
        var name2 = splitTitle[indexOfSlash + 1];

        var characterId = characterService.getCharacterIdByName(name1 || name2, characterList, mongoGameId)

        return characterId;

    }

    function getPlayer2CharacterId(title){
        var indexForAdditionalSpacing = title.indexOf('/');
        var newTitle = title.split('');
        newTitle[indexForAdditionalSpacing] = ' / ';
        newTitle = newTitle.join('');
        var splitTitle = newTitle.split(' ').filter(t=>t !== '');

        var indexOfSlash = splitTitle.indexOf('/');
        var name1 = splitTitle[indexOfSlash -1].trim();
        var name2 = splitTitle[indexOfSlash + 1].trim();

        var characterId = characterService.getCharacterIdByName(name1 || name2, characterList, mongoGameId)

            return characterId;

    }

    module.exports = run

// app.listen(process.env.PORT || 80);   

