// Layer icons of the keyboard, generated from the folders in public/via-extra-icons.
// The icon id the keyboard uses is the number at the start of the file name
// (PROTOCOL.md, Appendix A). Regenerate this file when icons are added.
export type ViaExtraIcon = {id: number; name: string; file: string};
export type ViaExtraIconGroup = {label: string; icons: ViaExtraIcon[]};

export const VIA_EXTRA_ICON_GROUPS: ViaExtraIconGroup[] = [
  {
    label: 'Office',
    icons: [
      {id: 1, name: 'text-editor', file: 'Office/001_text-editor.png'},
      {id: 2, name: 'notes', file: 'Office/002_notes.png'},
      {id: 3, name: 'document', file: 'Office/003_document.png'},
      {id: 4, name: 'spreadsheet', file: 'Office/004_spreadsheet.png'},
      {id: 5, name: 'presentation', file: 'Office/005_presentation.png'},
      {id: 6, name: 'pdf', file: 'Office/006_pdf.png'},
      {id: 7, name: 'calendar', file: 'Office/007_calendar.png'},
      {id: 8, name: 'alarm-clock', file: 'Office/008_alarm-clock.png'},
      {id: 9, name: 'calculator', file: 'Office/009_calculator.png'},
      {id: 10, name: 'office', file: 'Office/010_office.png'},
      {id: 11, name: 'education', file: 'Office/011_education.png'},
      {id: 12, name: 'mail', file: 'Office/012_mail.png'},
      {id: 13, name: 'chat', file: 'Office/013_chat.png'},
      {id: 47, name: 'home', file: 'Office/047_home.png'},
      {id: 48, name: 'folder', file: 'Office/048_folder.png'},
      {id: 49, name: 'trash', file: 'Office/049_trash.png'},
      {id: 85, name: 'notion', file: 'Office/085_notion.png'},
      {id: 86, name: 'obsidian', file: 'Office/086_obsidian.png'},
      {id: 87, name: 'word', file: 'Office/087_word.png'},
      {id: 88, name: 'excel', file: 'Office/088_excel.png'},
      {id: 89, name: 'powerpoint', file: 'Office/089_powerpoint.png'},
      {id: 90, name: 'outlook', file: 'Office/090_outlook.png'},
      {id: 91, name: 'thunderbird', file: 'Office/091_thunderbird.png'},
      {id: 97, name: 'zoom', file: 'Office/097_zoom.png'},
      {id: 98, name: 'teams', file: 'Office/098_teams.png'},
      {id: 99, name: 'slack', file: 'Office/099_slack.png'},
      {id: 100, name: 'discord', file: 'Office/100_discord.png'},
      {id: 101, name: 'teamviewer', file: 'Office/101_teamviewer.png'},
      {id: 108, name: 'money', file: 'Office/108_money.png'},
    ],
  },
  {
    label: 'Web & AI',
    icons: [
      {id: 14, name: 'browser', file: 'Web_AI/014_browser.png'},
      {id: 15, name: 'rss-news', file: 'Web_AI/015_rss-news.png'},
      {id: 16, name: 'podcast', file: 'Web_AI/016_podcast.png'},
      {id: 17, name: 'maps', file: 'Web_AI/017_maps.png'},
      {id: 18, name: 'weather', file: 'Web_AI/018_weather.png'},
      {id: 19, name: 'translator', file: 'Web_AI/019_translator.png'},
      {id: 53, name: 'claude', file: 'Web_AI/053_claude.png'},
      {id: 54, name: 'claude-code', file: 'Web_AI/054_claude-code.png'},
      {id: 55, name: 'chatgpt', file: 'Web_AI/055_chatgpt.png'},
      {id: 93, name: 'chrome', file: 'Web_AI/093_chrome.png'},
      {id: 94, name: 'firefox', file: 'Web_AI/094_firefox.png'},
      {id: 95, name: 'brave', file: 'Web_AI/095_brave.png'},
      {id: 96, name: 'opera', file: 'Web_AI/096_opera.png'},
      {id: 104, name: 'globe', file: 'Web_AI/104_globe.png'},
    ],
  },
  {
    label: 'Dev & System',
    icons: [
      {id: 20, name: 'help', file: 'Dev_System/020_help.png'},
      {id: 35, name: 'terminal', file: 'Dev_System/035_terminal.png'},
      {id: 36, name: 'code', file: 'Dev_System/036_code.png'},
      {id: 37, name: 'development', file: 'Dev_System/037_development.png'},
      {id: 38, name: 'engineering', file: 'Dev_System/038_engineering.png'},
      {id: 39, name: 'science', file: 'Dev_System/039_science.png'},
      {id: 40, name: 'package', file: 'Dev_System/040_package.png'},
      {id: 41, name: 'toolbox', file: 'Dev_System/041_toolbox.png'},
      {id: 42, name: 'settings', file: 'Dev_System/042_settings.png'},
      {id: 43, name: 'system-monitor', file: 'Dev_System/043_system-monitor.png'},
      {id: 44, name: 'password', file: 'Dev_System/044_password.png'},
      {id: 45, name: 'keyboard', file: 'Dev_System/045_keyboard.png'},
      {id: 76, name: 'vs-code', file: 'Dev_System/076_vs-code.png'},
      {id: 77, name: 'cursor', file: 'Dev_System/077_cursor.png'},
      {id: 78, name: 'sublime-text', file: 'Dev_System/078_sublime-text.png'},
      {id: 79, name: 'atom', file: 'Dev_System/079_atom.png'},
      {id: 80, name: 'github', file: 'Dev_System/080_github.png'},
      {id: 81, name: 'alacritty', file: 'Dev_System/081_alacritty.png'},
      {id: 82, name: 'kitty', file: 'Dev_System/082_kitty.png'},
      {id: 83, name: 'ghostty', file: 'Dev_System/083_ghostty.png'},
      {id: 84, name: 'wezterm', file: 'Dev_System/084_wezterm.png'},
      {id: 92, name: 'rescuetime', file: 'Dev_System/092_rescuetime.png'},
      {id: 106, name: 'mouse', file: 'Dev_System/106_mouse.png'},
    ],
  },
  {
    label: 'Creative',
    icons: [
      {id: 21, name: 'graphics', file: 'Creative/021_graphics.png'},
      {id: 22, name: 'color-picker', file: 'Creative/022_color-picker.png'},
      {id: 23, name: 'sliders', file: 'Creative/023_sliders.png'},
      {id: 24, name: 'image-viewer', file: 'Creative/024_image-viewer.png'},
      {id: 25, name: 'photo-camera', file: 'Creative/025_photo-camera.png'},
      {id: 26, name: 'video-camera', file: 'Creative/026_video-camera.png'},
      {id: 27, name: 'screenshot', file: 'Creative/027_screenshot.png'},
      {id: 28, name: 'video-player', file: 'Creative/028_video-player.png'},
      {id: 29, name: '3d-model', file: 'Creative/029_3d-model.png'},
      {id: 30, name: 'music-player', file: 'Creative/030_music-player.png'},
      {id: 31, name: 'microphone', file: 'Creative/031_microphone.png'},
      {id: 32, name: 'speaker', file: 'Creative/032_speaker.png'},
      {id: 33, name: 'guitar', file: 'Creative/033_guitar.png'},
      {id: 34, name: 'metronome', file: 'Creative/034_metronome.png'},
      {id: 56, name: 'obs-studio', file: 'Creative/056_obs-studio.png'},
      {id: 57, name: 'davinci-resolve', file: 'Creative/057_davinci-resolve.png'},
      {id: 58, name: 'premiere-pro', file: 'Creative/058_premiere-pro.png'},
      {id: 59, name: 'after-effects', file: 'Creative/059_after-effects.png'},
      {id: 60, name: 'animate', file: 'Creative/060_animate.png'},
      {id: 61, name: 'photoshop', file: 'Creative/061_photoshop.png'},
      {id: 62, name: 'illustrator', file: 'Creative/062_illustrator.png'},
      {id: 63, name: 'indesign', file: 'Creative/063_indesign.png'},
      {id: 64, name: 'lightroom', file: 'Creative/064_lightroom.png'},
      {id: 65, name: 'figma', file: 'Creative/065_figma.png'},
      {id: 66, name: 'blender', file: 'Creative/066_blender.png'},
      {id: 67, name: 'prusaslicer', file: 'Creative/067_prusaslicer.png'},
      {id: 68, name: 'bambu-studio', file: 'Creative/068_bambu-studio.png'},
      {id: 69, name: 'kicad', file: 'Creative/069_kicad.png'},
      {id: 70, name: 'audition', file: 'Creative/070_audition.png'},
      {id: 71, name: 'audacity', file: 'Creative/071_audacity.png'},
      {id: 72, name: 'ardour', file: 'Creative/072_ardour.png'},
      {id: 73, name: 'reaper', file: 'Creative/073_reaper.png'},
      {id: 74, name: 'plexamp', file: 'Creative/074_plexamp.png'},
      {id: 75, name: 'spotify', file: 'Creative/075_spotify.png'},
      {id: 107, name: 'youtube-play', file: 'Creative/107_youtube-play.png'},
    ],
  },
  {
    label: 'Games & Fun',
    icons: [
      {id: 46, name: 'games', file: 'Games_Fun/046_games.png'},
      {id: 50, name: 'love', file: 'Games_Fun/050_love.png'},
      {id: 51, name: 'cool', file: 'Games_Fun/051_cool.png'},
      {id: 52, name: 'smile', file: 'Games_Fun/052_smile.png'},
      {id: 102, name: 'steam', file: 'Games_Fun/102_steam.png'},
      {id: 103, name: 'retroarch', file: 'Games_Fun/103_retroarch.png'},
      {id: 105, name: 'house', file: 'Games_Fun/105_house.png'},
    ],
  },
];

const ICON_FILES: Record<number, string> = {};
VIA_EXTRA_ICON_GROUPS.forEach((group) =>
  group.icons.forEach((icon) => {
    ICON_FILES[icon.id] = icon.file;
  }),
);

// URL of an icon image, or undefined for an id without a picture
export const viaExtraIconUrl = (id: number): string | undefined =>
  ICON_FILES[id]
    ? `${import.meta.env.BASE_URL}via-extra-icons/${ICON_FILES[id]}`
    : undefined;
