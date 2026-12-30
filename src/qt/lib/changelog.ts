export const APP_VERSION = '3.0.0';

export const CHANGELOG: { version: string; date: string; parts: { title: string; notes: string[] }[] }[] = [
  {
    version: '3.0.0',
    date: '2026-12',
    parts: [
      {
        title: 'New everywhere',
        notes: [
          'A new, much faster Q-Tube: pages open at once from what your device remembers, and Back returns you to the same spot.',
          'Q-Tube speaks the twelve languages of Qortal Hub and follows the one you choose there. Settings has a choice of its own. What people publish stays as they wrote it.',
          'Five looks: Q-Tube Lite (plain and fast), Q-Tube Premium (matches Qortal Hub), Q-Tube Classic, Black and White, with accent colours, their own icons and their own loading animation.',
          'Made for phones too: a bar at the bottom, swipes between tabs, and a Back button that closes what is open first.',
          'What comes from another app says so, and the name of that app opens it there in a new tab: a song in Q-Music, its artist in Ear-Bump, an album in Q-Share, an episode in SubWire, a comment in Torq, a movie in Subscreen.',
          'Works with every Q-Tube video, playlist, like, comment and Super Like there is, and with videos published by LinQ.',
        ],
      },
      {
        title: 'Finding something to watch',
        notes: [
          'Home has Revs, Trending, Continue watching, Continue listening, your subscriptions, Watch later, Super Likes and For you. For you is worked out on your device: nothing about what you watch is sent anywhere.',
          'Movies and TV Series have pages of their own, with posters, ratings, seasons and episodes, and a page for everyone in the cast and crew. They bring back what you watched last, and show titles like it.',
          'Genres and categories stand alone now, and a title can have up to four: Sci-Fi and Adventure, or Comedy and Romance. New ones include Blockchain, Crypto, Space, Podcast and True Crime.',
          'Search suggests videos and channels as you type, a channel also by one word of its name. It asks "Did you mean", finds playlists too, and opens a pasted Q-Tube link.',
          'With a node of your own, titles your node had lost the details of are back in the lists and the search.',
          'Hide this channel, in the More menu of every channel, takes its videos, Revs, comments and notifications out of Q-Tube on this device. Show again brings them back.',
        ],
      },
      {
        title: 'Music',
        notes: [
          'Music has a place of its own under TV Series: thousands of songs published with Ear-Bump and Q-Music, the music shared in Q-Share as albums, and Q-Tube’s music videos.',
          'Browse new songs, 25 genres, albums and artists, or search in all of them. Every song shows its artist and who published it.',
          'Songs play on while you browse, with a queue you can change, shuffle and repeat, and with the media keys and lock screen of your device. A video pauses them.',
          'Buttons go back and forward in a song, by the step you choose in Settings. From Recently played, or from Continue listening on Home, a song of 10 minutes or more goes on where you left it.',
          'Music opens with what is yours: the songs and music videos you played last, songs picked for you, and further down your artists. It is worked out on your device.',
          'Albums, artists, genres, an album, a playlist of songs and the other lists have a small search of their own once they are longer.',
          'The newest music videos have a row of their own. Music videos has all of them, with a search and the kinds of music, and one you open there has a display of its own: its artist, its kind, more like it and a queue that plays on or shuffles.',
          'The next song is fetched while one plays and follows without a gap. With streaming turned on in your node, a song starts while the rest of it still downloads: the player says in how many seconds, and shows what is here.',
          'Music videos can go in the queue between the songs: their sound plays, with their picture as the cover, and Watch the video opens them at the same moment.',
          'Save as playlist publishes what is in the player as a playlist of your channel, songs and music videos mixed. Add more to it from the menu of any song or video. The Music page has a row of playlists.',
          'Your liked songs, the ones played last and the queue stay on this device.',
        ],
      },
      {
        title: 'Podcasts',
        notes: [
          'Podcasts has a place of its own under Music: shows, new episodes and interviews, by topic, with a search in all of them.',
          'Every show has a page with all of its episodes, the newest or the oldest first. Continue listening brings back the ones you have begun, and there are rows for new episodes of your shows and for what you heard last.',
          'An episode opened there has a display of its own: its show, its guest, its chapters and the episodes that play after it.',
          'The public episodes of SubWire are in it too, with their cover and show notes, also those that are only sound.',
          'Older videos are found by what their title and description say. One published as a Podcast or an Interview is always there.',
        ],
      },
      {
        title: 'Revs',
        notes: [
          'Short vertical videos, shared with Torq: tap right or left for the next or the one before, swipe sideways for the next person, up for the replies, down to close.',
          'Everyone who posted a Rev has a ring around their picture: tap it to watch them. All Revs shows everyone’s, and channels show their own.',
          'Post your own with Quick Rev: pick or record up to 3 minutes. Up to 10 videos can be posted at once, each with a caption of its own, in the order you choose. Likes, reactions and replies are the same as in Torq.',
          'Hide Revs takes the row off Home; Show Revs brings it back.',
        ],
      },
      {
        title: 'Watching',
        notes: [
          'The video goes on in a small player while you browse, and in the background on a phone with the screen off. Picture in picture floats it over other apps.',
          'The player has seek previews, speed up to 4×, chapters, theater mode, gestures, keys (Shift+? lists them) and it remembers where you stopped, on every card too.',
          'With streaming turned on in your node, a video can start while the rest of it still downloads. The player counts down the seconds until then, or says how many of the pieces it needs are here, and the grey part of the timeline is what your node already has: you can jump there at once.',
          'With streaming the loading screen also says from how many peers the video comes. Click the number to see how many of the missing pieces each one has.',
          'In Q-Tube Lite there is a small game of falling blocks for the time a video loads, when your node fetches all of a video before it plays. Settings, under Video and audio, turns it on or off.',
          'Point at a video published with this version and a short silent clip of it plays. On a phone, the one in the middle of the screen plays its clip by itself. Older videos show their pictures.',
          'Subtitles with clear language names, your own size, colours and timing, and a transcript you can search and tap.',
          'Downloads carry on after a lost connection, show in the bell with their progress, and can bring the subtitles along.',
          'Watch next: publishers choose what plays after a video, and Autoplay follows that first. The next video is fetched while one plays and starts at once; with Autoplay off nothing is fetched.',
        ],
      },
      {
        title: 'Publishing',
        notes: [
          'One Publish button for everything: Video, Movie, TV Series, Rev, Podcast and Music. All but Rev have categories of their own, and you can change between those at any time, also among the categories: what you picked and typed goes along.',
          'Music asks what kind of music it is, from 25 kinds. Podcast asks whether it is a podcast or an interview, and what it is about.',
          'Publish songs too: MP3, M4A, FLAC, WAV and more, a whole album at once. Each becomes a video with its cover as the picture, made on your device with the sound as it is where possible. People can save it as a video or as the song alone. Podcasts take audio files the same way.',
          'Songs, podcasts and videos can go on Q-Share too, with one switch: a share for each album with its original files, one for each file, or all in one, in a new collection of yours or one you have. Pick a folder to take several albums at once.',
          'Link a video that is on QDN already, from any app: search for it or paste its link. Only its title, picture and details are published, the file stays where it is.',
          'Several videos at once, pictures taken from the video, playlists, cast and crew and subtitle files, mostly with one approval. If something does not go through, Try again sends only what is missing.',
          'Your videos get a short silent clip of three moments, for whoever points at them. It is made on your device while you fill in the details.',
          'Mention people, Q-Apps and websites with @ in descriptions, comments, replies and Super Likes. Qortal links and web links can be pressed.',
          'Add a button to your video that opens a Q-App, a website, a group or a web page.',
          'New genres for many of your older titles in one go, 20 for each approval.',
          'Publish under any of your names, and give your channel a description.',
        ],
      },
      {
        title: 'Together',
        notes: [
          'Comments are shared with Torq and Subscreen: one conversation in all three. Yours show at once, and can be answered, edited and deleted.',
          'Like or dislike comments and answers: the best ones come first. Likes show in Torq too. Small labels beside a name tell how that person voted on the video, and on the comment they answer.',
          'Super Likes can carry a message and be answered. Yours shows at once and says what becomes of the payment and the message. See who liked, Super Liked and commented on a video or a channel.',
          'The bell tells you about likes, Super Likes, comments, answers and mentions. Choose which in Settings, and get all but the likes from Qortal Hub too.',
          'History, Watch later, your own lists, and an encrypted copy of your subscriptions that keeps your devices in step.',
        ],
      },
    ],
  },
];
