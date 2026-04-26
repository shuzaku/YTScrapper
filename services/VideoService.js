var Video = require("../models/videos")
var moment = require('moment');

async function videoUrlExists(youtubeVideoId) {
  const existing = await Video.findOne({ Url: youtubeVideoId }).lean();
  return existing !== null;
}

async function filterOutExistingUrls(videoIds) {
  const existingDocs = await Video.find({ Url: { $in: videoIds } }, { Url: 1 }).lean();
  const existingSet = new Set(existingDocs.map(doc => doc.Url));
  return videoIds.filter(id => !existingSet.has(id));
}

async function postVideos(matches, channelId){
  console.log(`saving videos`)

  const videos = matches.map(match => {
    const video = {
      Url: match.VideoUrl,
      ContentType: "Match",
      VideoType: "youtube",
      GameId:  match.GameId,
      ContentCreatorId: channelId
    };
    
    if (match.publishedAt) {
      video.PublishedAt = moment.isMoment(match.publishedAt) 
        ? match.publishedAt.toDate() 
        : match.publishedAt;
    }
    
    return video;
  });

  if (videos.length === 0) {
    console.log('No videos to save.');
    return;
  }

  console.log(`Saving ${videos.length} new video(s).`);
  await Video.insertMany(videos);
}

module.exports = { postVideos, videoUrlExists, filterOutExistingUrls };