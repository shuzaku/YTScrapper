var Video = require("../models/videos")
var moment = require('moment');

function postVideos(matches, channelId){
  console.log(`saving videos `)
  return new Promise((resolve, reject) => {
    var videos = matches.map(match => {
      var video = {
        Url: match.VideoUrl,
        ContentType: "Match",
        VideoType: "youtube",
        GameId:  match.GameId,
        ContentCreatorId: channelId
      };
      
      // Include publishedAt if available (from YouTube API)
      if (match.publishedAt) {
        // Handle both moment objects and Date objects
        video.PublishedAt = moment.isMoment(match.publishedAt) 
          ? match.publishedAt.toDate() 
          : match.publishedAt;
      }
      
      return video;
    })

    Video.insertMany(videos, function(error,){
      if (error) {
        console.log(error);
        reject();
      }
      resolve();
    })    
  });
}

module.exports = { postVideos };