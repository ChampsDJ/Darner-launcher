// Where every setting stands and what it is called. The settings themselves (values, descriptions, files) come from catalog.json and app.js.
// A plain key is a graphics option, "+key" one of F1's rows, "*key" a row the launcher draws or only F1 has, "DARNER_X" a start switch (ENV in app.js).
// What Darner adds later and is not named here is still shown: at the end of the page nearest to its place in F1, under "New Settings".

const PAGES = [
  ['graphics', 'Graphics', [
    ['Resolution and Upscaling', '*console resolution upscaler upscaler_mode +dlss_preset scaling_mode +supersampling +adapter'],
    ['Sharpness', 'upscaler_sharpening +sharpener taa +aniso +mip_bias'],
    ['Detail', 'texture_detail sharper_textures draw_distance car_detail_distance +hair'],
    ['Ray Tracing', '+ray_tracing +distant_rt_shadows reflection_quality +water_filter'],
    ['Ray Reconstruction', '+ray_reconstruction +rr_preset +rr_raw'],
  ]],
  ['display', 'Display', [
    ['Window', '+display_mode +monitor +stretch +dark_title'],
    ['HDR', '+hdr +hdr_paper_white +hdr_max_nits'],
    ['Widescreen', '+aspect_ratio +ultrawide +ultrawide_scale +pause_bars +cutscene_bars'],
    ['Brightness and Color', 'exposure gamma color_temperature +shadow_lift'],
  ]],
  ['framegen', 'Frame Rate', [
    ['Frame Rate and Sync', 'frame_rate stay_under_screen +tearing sync_interval +pace'],
    ['Frame Generation', 'frame_generation frame_generator +fg_backend +cutscene_gate *fetch'],
    ['Response Time', 'reflex frame_warp frame_warp_reach'],
    ['Add-On Files', '+mfg_unlocker +force_mfg_rtx40 +fsr4_int8'],
  ]],
  ['effects', 'Lighting & Effects', [
    ['Motion Blur', 'motion_blur motion_blur_limit motion_blur_scale'],
    ['Screen Effects', '+depth_of_field +lens_flare +heat_haze +fog_filter +vignette +aim_vignette'],
    ['Dark Screen Edges', '+darkening_strength +screen_gradient +screen_overlay'],
    ['Lighting', '+steady_light +water_light +glass_color'],
    ['Lighting Without Ray Tracing', '+light_estimate +probe_light +neutral_probe +reflection_estimate +mirror_light +fog_cap'],
  ]],
  ['dlss5', 'DLSS 5', []],
  ['game', 'Game', [
    ['Starting the Game', '+skip_intro +skip_start DARNER_PROFILE_AUDIO DARNER_NO_MODS'],
    ['Downloadable Content (DLC)', '+dlc_owned'],
    ['World', '+weather crowd_density traffic_density'],
    ['Sound', '+dsp_gain DARNER_SOUND_BACKS +audio_heap_lock'],
    ['In the Background', '+quiet_behind +fps_behind +pause_idle +keep_awake'],
    ['Achievements and Pause Menu', '+achievements DARNER_ACH_TROPHY +pause_entries'],
    ['Screenshots', '+screenshot_folder *shot_name *phone_photos'],
  ]],
  ['camera', 'Camera', [
    ['First Person', 'first_person first_person_prompt +view_key +view_notice'],
    ['Field of View', 'first_person_fov first_person_vehicle_fov third_person_fov third_person_vehicle_fov'],
    ['Vehicle Camera', '+vehicle_auto_center'],
  ]],
  ['controls', 'Keyboard & Mouse', [
    ['Input', '+controls +pc_controls +game_keyboard +mouse_capture +english_keyboard *mnk +bindings_only'],
    ['Aiming and Looking', '+sensitivity DARNER_ADS_SENS +native_mouse +mouse_linear_look DARNER_MOUSE_CAMERA_SMOOTH_MS +invert_y +lmb_melee'],
    ['Menus, Map and Wheels', '+menu_mouse +wheel_invert +wheel_sensitivity +map_drag_sensitivity +map_drag_invert +map_key_speed'],
    ['Driving and Flying', '+gas_rise *keyboard_driving +wheel_hold DARNER_FLIGHT_MOUSE'],
    ['Key Strength', '+lt_strength +rt_strength +strength_step'],
  ]],
  ['controller', 'Controller', [
    ['Controllers', '+prompts +dualsense +ds_link +generic_pads +hid_pads *pad_map DARNER_PS_CREATE_SELECT'],
    ['Vibration', '+vibration_strength +trigger_vibration_strength +vibration_game'],
    ['Vehicle Vibration', '+vibration_braking +vibration_traction +vibration_shifts +vibration_damage +vibration_crashes +vibration_landings +vibration_vehicle_strength +vibration_driving_strength DARNER_IMPULSE_GAIN DARNER_IMPULSE_WHEELS'],
    ['Weapon Vibration', '+vibration_gunfire +vibration_gunfire_strength +vibration_gunfire_duration +vibration_aim_strength'],
    ['DualSense Haptics and Triggers', '+ds_haptics +ds_haptics_boost +ds_triggers +ds_trigger_strength +ds_aim_trigger +ds_shoot_trigger +ds_brake_trigger +ds_gas_trigger +ds_stiffness +ds_speed_limiter'],
    ['DualSense Speaker', '+ds_speaker +ds_speaker_volume +ds_phone +ds_police_radio +ds_mute_button'],
    ['DualSense Lights', '+ds_lightbar +ds_lightbar_first +ds_lightbar_second +ds_police_lights +ds_wanted_stars'],
    ['PlayStation Gyro and Touchpad', '+ds_gyro +ds_touchpad +ds_touch_speed +ds_touch_invert +ds_swipe_up +ds_swipe_down +ds_swipe_left +ds_swipe_right +ds_swipe_up_hold +ds_swipe_down_hold +ds_swipe_left_hold +ds_swipe_right_hold'],
    ['Steam Controller', '+sc_gyro +sc_haptics DARNER_GRIPS_LOWPASS_HZ'],
  ]],
  ['overlay', 'Overlay & F1', [
    ['On Screen', '+fps_line +what_limits_fps +panel_shown +perf_overlay +panel_corner +building_notice'],
    ['Shown in the Panel', '+stats_fps +stats_game +stats_picture +stats_gpu +stats_gpu_temp +stats_memory +stats_cpu +stats_specs +stats_graphs +panel_small_detail'],
    ['Panel Look', '+panel_scale +panel_opacity +stats_see +panel_color +panel_font'],
    ['F1 Menu', 'language +menu_layout +menu_graphs DARNER_UI_PCT +mod_keys +f10_key *see *text'],
  ]],
  ['memory', 'Memory', [
    ['Video Memory', '+card_budget +stream_budget +rrb nvapi_cvv *heap'],
    ['PC Memory (RAM)', '+host_cache +ram_trim +pipeline_release'],
    ['Texture Cache on Disk', 'DARNER_DSTORAGE_CACHE_GB'],
  ]],
  ['launcher', 'Launcher', [
    ['When Darner Starts', 'DARNER_UPDATE_CHECK DARNER_NV_HEAP_OFFER +advisor'],
  ]],
  ['advanced', 'Advanced', [
    ['Processor', '+recording_threads +record_side +preload_workers'],
    ['Game Fixes', '+record_guard +leave_out'],
    ['Troubleshooting', 'DARNER_PLAY_LOG *bug_bundle *benchmark'],
  ]],
  ['experimental', 'Experimental', [
    ['HUD', 'hud_placement hud_scale'],
    ['Performance', '+fast_sim DARNER_REFLEX_LEAD DARNER_PARALLEL_COMPUTE DARNER_PC_RENDER_OFFLOAD DARNER_PACKED_GRASS DARNER_TITLE_PRIORITIES DARNER_EFFICIENCY_MODE'],
    ['Video Memory', 'DARNER_KEEP_ON_CARD DARNER_MAKE_ROOM'],
    ['Picture Fixes', 'DARNER_LIGHT_EARLY DARNER_HAIR_SHADOW DARNER_WATER_ORDER DARNER_RR_GLASS_GUIDES DARNER_RR_SSS_GUIDE DARNER_POSTFX_GRID DARNER_POSTFX_GUIDE'],
    ['Crash Fixes', '+skip_title_asserts DARNER_SCRIPT_NULL'],
    ['Troubleshooting', '+stats_cost DARNER_D3D12_DRED DARNER_D3D12_DEBUG DARNER_STACKS_AT_KILL DARNER_AGILITY'],
  ]],
];

// The game's own options that nobody has found the effect of (F1's UNTESTED page): the first group whose pattern fits, on Experimental.
const UNTESTED = [
  ['Untested: Textures', /texture|pom_/],
  ['Untested: Shadows', /shadow/],
  ['Untested: Water', /water/],
  ['Untested: Lighting and Effects', /light|illumination|volumetric|lens|particle|scatter|transmission|ssro|timecycle|sharpen|mirror/],
  ['Untested: Detail', /lod|detail|tree|grass|hair|fur|decal|tessellation|surface|imposter|vehicle|cull|damage/],
  ['Untested: Rendering', /./],
];

const DLSS5_GROUPS = [
  ['', 'enabled'], ['Model', 'preset style passes resolution'], ['Strength', 'intensity tone color structure skin'], ['Keep As Is', 'lights ui mask'],
];

// Names that differ from Darner's own. Every other name is Darner's, in title case. ("d:" is DLSS 5's.)
const LABELS = {
  scaling_mode: 'Game Render Scale', adapter: 'Graphics Card', dlss_preset: 'DLSS Model', mip_bias: 'Texture Sharpness (LOD Bias)', sharpener: 'DLSS Sharpener',
  texture_detail: 'Texture Detail', rr_raw: 'Raw Reflections', ray_reconstruction: 'DLSS Ray Reconstruction', rr_preset: 'Ray Reconstruction Model', distant_rt_shadows: 'Distant Ray-Traced Shadows',
  water_filter: 'Smoother Water Reflections',
  display_mode: 'Window Mode', hdr: 'HDR', hdr_max_nits: 'HDR Peak Brightness', stretch: 'Stretch to Fill the Window', pause_bars: 'Bars Beside the Pause Menu and Map', exposure: 'Exposure',
  shadow_lift: 'Lift Dark Shadows', dark_title: 'Dark Title Bar', ultrawide: 'Ultrawide Interface', ultrawide_scale: 'Ultrawide Interface Size',
  frame_rate: 'Frame Rate Limit', stay_under_screen: 'Stay Under the Screen\'s Refresh Rate', tearing: 'Allow Tearing (No VSync)', sync_interval: 'Screen Refreshes per Frame',
  cutscene_gate: 'Pause Frame Generation in Cutscenes', fetch: 'Frame Generation Files', frame_warp_reach: 'Frame Warp Reach',
  mfg_unlocker: 'MFG Unlocker (RTX 20/30/40)', force_mfg_rtx40: 'Force 3x on RTX 40', fsr4_int8: 'FSR 4 INT8 Model',
  screen_gradient: 'Darkened Screen Edges', darkening_strength: 'Darkening Strength', aim_vignette: 'Vignette When Aiming and at Speed', glass_color: 'Brown Beer Bottle Fix',
  probe_light: 'Light Estimate by Probes', fog_cap: 'Fog Brightness Limit',
  skip_intro: 'Skip Intro Videos', skip_start: 'Skip Start Screen', dlc_owned: 'Use Installed DLC', weather: 'Weather Fix', dsp_gain: 'World Speaker Volume',
  audio_heap_lock: 'Keep Audio in RAM', quiet_behind: 'Mute in the Background', fps_behind: 'Frame Rate Limit in the Background', pause_idle: 'Idle Power Saver', keep_awake: 'Keep Screen On',
  pause_entries: 'Darner\'s Pause Menu Entries',
  DARNER_PROFILE_AUDIO: 'Player Picker Sounds', DARNER_NO_MODS: 'Start Without Mods', DARNER_SOUND_BACKS: '5.1 Sound: Sides to the Back', DARNER_ACH_TROPHY: 'Trophy Icon for Achievements',
  first_person: 'First-Person View', first_person_prompt: 'First-Person Button Prompt', view_key: 'F7 Changes the View', view_notice: 'View Change Notice',
  vehicle_auto_center: 'Center the Camera Behind the Vehicle',
  DARNER_ADS_SENS: 'Aiming Sensitivity', DARNER_MOUSE_CAMERA_SMOOTH_MS: 'Mouse Camera Smoothing', DARNER_FLIGHT_MOUSE: 'Fly with the Mouse',
  native_mouse: 'Direct Mouse Aim', mouse_linear_look: 'No Stick Acceleration for the Mouse', invert_y: 'Invert Mouse Y', lmb_melee: 'Left Click When Unarmed', wheel_sensitivity: 'Radial Wheel Sensitivity',
  gas_rise: 'Gradual Gas on Keyboard', wheel_hold: 'Hold to Keep the Radio Wheel Open', lt_strength: 'Left Trigger Keys (Aim / Brake)', rt_strength: 'Right Trigger Keys (Shoot / Gas)',
  strength_step: 'Strength Hotkey Step', bindings_only: 'Use Assigned Keys Only', pc_controls: 'Control Scheme',
  dualsense: 'PlayStation Controllers', ds_link: 'PlayStation Connection', DARNER_PS_CREATE_SELECT: 'Create Button Is Also Select', DARNER_GRIPS_LOWPASS_HZ: 'Grip Haptics Frequency Limit',
  vibration_braking: 'Braking', vibration_traction: 'Wheel Spin and Drifts', vibration_shifts: 'Gear Shifts', vibration_damage: 'Engine Damage', vibration_crashes: 'Crashes', vibration_landings: 'Landings',
  vibration_vehicle_strength: 'Vehicle Event Strength', vibration_driving_strength: 'Road Feedback Strength', DARNER_IMPULSE_GAIN: 'Vehicle Trigger Strength', DARNER_IMPULSE_WHEELS: 'Feel the Wheels Slip',
  vibration_gunfire: 'Gunfire', vibration_aim_strength: 'Aiming Strength', vibration_game: 'Game Rumble',
  ds_haptics: 'DualSense Haptics', ds_lightbar: 'Light Bar', ds_lightbar_first: 'Light Bar: First Character', ds_lightbar_second: 'Light Bar: Second Character', ds_gyro: 'PlayStation Gyro Aiming',
  sc_gyro: 'Steam Controller Gyro Aiming', sc_haptics: 'Grip and Trigger Haptics',
  fps_line: 'FPS Line', panel_shown: 'Performance Panel Now', perf_overlay: 'Performance Panel at Start', panel_corner: 'FPS and Stats Position', building_notice: 'Shader Building Message',
  stats_picture: 'Resolution, DLSS and Ray Tracing', stats_gpu: 'GPU Time and Draws', stats_graphs: 'Graphs', stats_see: 'Panel See-Through', panel_scale: 'Panel Size', panel_color: 'Panel Color',
  panel_small_detail: 'Frame Time and 1% Low (Small Panel)', panel_opacity: 'Panel Background',
  language: 'Darner Language', menu_layout: 'F1 Menu Position', menu_graphs: 'F1 Menu Graphs', mod_keys: 'F1 to F4 Open Darner\'s Tools', f10_key: 'F10 Opens the F1 Menu', DARNER_UI_PCT: 'F1 Menu and Notice Size',
  rrb: 'Reverse ReBAR', nvapi_cvv: 'CPU-Visible Video Memory (NVIDIA)', heap: 'NVIDIA Shader Heap', host_cache: 'Textures Kept in RAM', ram_trim: 'Give Unused RAM Back', pipeline_release: 'Free Idle Pipelines',
  DARNER_DSTORAGE_CACHE_GB: 'Texture Cache Size',
  DARNER_UPDATE_CHECK: 'Tell Me About New Versions', DARNER_NV_HEAP_OFFER: 'Offer to Raise the NVIDIA Shader Heap', advisor: 'Startup Advice in the Log',
  recording_threads: 'Recording Threads', record_side: 'Render Thread Priority Boost', preload_workers: 'Shader Precompile Workers', record_guard: 'Record Set Guard', leave_out: 'Heap Defrag and Heat Haze',
  DARNER_PLAY_LOG: 'Write play.log',
  fast_sim: 'Fast Simulation', stats_cost: 'Show What the Panel Costs', skip_title_asserts: 'Step Over Game Checks',
  DARNER_REFLEX_LEAD: 'Darner\'s Own Reflex Timing', DARNER_PARALLEL_COMPUTE: 'Parallel Async Compute (NVIDIA)', DARNER_PC_RENDER_OFFLOAD: 'Command List Threads', DARNER_KEEP_ON_CARD: 'What Stays on the Card First',
  DARNER_MAKE_ROOM: 'Make Room When Windows Moves Memory Out', DARNER_LIGHT_EARLY: 'Steady New Indirect Light', DARNER_HAIR_SHADOW: 'Hair in the Sun\'s Shadow', DARNER_WATER_ORDER: 'Water Ripple Timing',
  DARNER_PACKED_GRASS: 'Packed Grass Shaders', DARNER_TITLE_PRIORITIES: 'Game Thread Priorities', DARNER_EFFICIENCY_MODE: 'Windows Efficiency Mode',
  DARNER_RR_GLASS_GUIDES: 'Ray Reconstruction: Glass', DARNER_RR_SSS_GUIDE: 'Ray Reconstruction: Skin', DARNER_POSTFX_GRID: 'Exposure Grid Without Dark Edges', DARNER_POSTFX_GUIDE: 'Exposure Lookup Matches the Grid',
  DARNER_SCRIPT_NULL: 'Scripts Survive Missing Objects', DARNER_STACKS_AT_KILL: 'Thread Stacks on a Watchdog Stop', DARNER_AGILITY: 'Use Windows\' Own D3D12', DARNER_D3D12_DEBUG: 'D3D12 Debug Layer',
  DARNER_D3D12_DRED: 'Device-Removed Data (DRED)',
  texture_quality: 'Texture Quality', texture_distance_all: 'Texture Distance: All', texture_distance_high_mat: 'Texture Distance: High Materials', texture_distance_medium_mat: 'Texture Distance: Medium Materials',
  texture_distance_low_mat: 'Texture Distance: Low Materials', texture_distance_buildings: 'Texture Distance: Buildings', texture_distance_objects: 'Texture Distance: Objects', texture_distance_hd_models: 'Texture Distance: HD Models',
  texture_distance_lone_hd: 'Texture Distance: Lone HD Models', texture_distance_distant: 'Texture Distance: Distant', texture_distance_far_1: 'Texture Distance: Far 1', texture_distance_far_2: 'Texture Distance: Far 2',
  texture_distance_far_3: 'Texture Distance: Far 3', texture_distance_far_4: 'Texture Distance: Far 4', texture_upgrades_a_frame: 'Texture Upgrades per Frame', sharpen_intensity: 'Second Sharpening Strength',
  'd:enabled': 'DLSS 5', 'd:passes': 'Passes', 'd:resolution': 'Working Resolution', 'd:preset': 'Model Preset', 'd:style': 'Style', 'd:intensity': 'Intensity', 'd:tone': 'Local Tone', 'd:color': 'Color Tone',
  'd:lights': 'Keep Lights', 'd:structure': 'Local Structure', 'd:skin': 'Skin Structure', 'd:mask': 'Automatic Mask', 'd:ui': 'Protect the Interface',
};

// Choices that read badly as Darner writes them: { setting: { value: name } }.
const CHOICES = {
  upscaler: { 'DLSS where the card has it, else FSR': 'DLSS or FSR' },
  upscaler_mode: { 'native with DLSS, quality with FSR and XeSS': 'By Upscaler' },
  skip_intro: { 0: 'Off', 1: 'On', all: 'On, Menu Video Too' },
  monitor: { '#1': 'Monitor 1', '#2': 'Monitor 2', '#3': 'Monitor 3', '#4': 'Monitor 4' },
  language: { en: 'English', de: 'Deutsch', fr: 'Français', pl: 'Polski', tr: 'Türkçe', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', es: 'Español', 'pt-BR': 'Português (Brasil)', ru: 'Русский', it: 'Italiano', cs: 'Čeština' },
};

const ABOUTS = {
  skip_intro: 'Skips the logo and intro videos before the menu. "Menu Video Too" also leaves out the moving picture behind the menu, which then stays dark.',
  skip_start: 'The "press a button" screen after the intro is answered for you, so the game goes on by itself.',
  dlc_owned: 'For the game\'s downloadable content (DLC). On: the game is told you own its add-ons, so extra content that is already in your game files is used. Meant for players who own them on their console. Takes effect at the next start.',
};
