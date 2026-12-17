export const IMAGE_PATTERN = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/i;
export const AUDIO_PATTERN = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba|wma)$/i;
export const VIDEO_PATTERN = /\.(mp4|webm|ogv|mov|m4v|mkv|avi)$/i;
export const SHEET_PATTERN = /\.(xlsx|xlsm|xls|csv)$/i;
export const PDF_PATTERN = /\.pdf$/i;
export const FRAME_PATTERN = /\.(pdf|xlsx|xlsm|xls|csv|txt|md|json|log|xml|ya?ml|ini|py|js|html|css)$/i;
export const WEB_URL_PATTERN = /^https?:\/\//i;
export const CRAWL_NODE_WIDTH = 360;
export const CRAWL_NODE_HEIGHT = 260;
export const CRAWL_GAP_X = 70;
export const CRAWL_GAP_Y = 80;
export const CRAWL_COLUMNS = 5;
export const MIN_NODE_WIDTH = 120;
export const MAX_NODE_WIDTH = 640;
export const MIN_NODE_HEIGHT = 80;
export const MAX_NODE_HEIGHT = 640;
export const NODE_WIDTH_STEP = 60;
export const NODE_WIDTH_WHEEL_STEP = 30;
export const CANVAS_DOT_SIZE = 24;
export const DEFAULT_LINK_COLOR = "#657087";
export const DEFAULT_NODE_COLOR = "#171d2a";
export const DEFAULT_FONT_COLOR = "#edf1f7";
export const MIN_CANVAS_ZOOM = 0.5;
export const MAX_CANVAS_ZOOM = 2;
export const CANVAS_ZOOM_STEP = 0.1;
export const MIN_LINK_WIDTH = 1;
export const MAX_LINK_WIDTH = 12;
export const DEFAULT_LINK_WIDTH = 2;
export const LINK_BORDER_EXTRA = 4;
export const PALETTE_LIMIT = 18;
export const DEFAULT_INSPECTOR_WIDTH = 280;
export const MIN_INSPECTOR_WIDTH = 220;
export const MAX_INSPECTOR_WIDTH = 720;
export const INSPECTOR_WIDTH_STORAGE = "mundinhos.inspectorWidth";
export const VIEWPORT_STORAGE_PREFIX = "mundinhos.viewport.";
export const DEFAULT_FONT_SIZE = 12;
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 48;
export const FONT_FAMILIES = [
  { label: "Padrão", value: "" },
  { label: "Sans-serif", value: 'Inter, "Segoe UI", sans-serif' },
  { label: "Serifada", value: "Georgia, 'Times New Roman', serif" },
  { label: "Monoespaçada", value: '"Cascadia Code", Consolas, monospace' },
  { label: "Manuscrita", value: '"Comic Sans MS", "Segoe Print", cursive' },
];
export const WORLD_REFRESH_MS = 3 * 60 * 1000;
