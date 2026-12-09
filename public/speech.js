// Turns the camera's on-screen menu labels into words a voice can say naturally.
// "Cnct./Remote Sht." -> "Connection and Remote Shooting", "RAW & JPEG/RAW & HEIF" ->
// "RAW and JPEG or RAW and HEIF". The page keeps showing Sony's original labels.

// Sony's menu abbreviations, said in full. Word-boundary matches, applied in order.
const ABBREVIATIONS = [
  [/\bw\//gi, "with "],
  [/\bCnct\.?/g, "Connection"],
  [/\bSht\.?/g, "Shooting"],
  [/\bShoot\./g, "Shooting"],
  [/\bSet\.(?=\s|$|\/)/g, "Settings"],
  [/\bComp\./g, "Compensation"],
  [/\bDisp\.?(?=\s|$|\/)/g, "Display"],
  [/\bFunc\./g, "Function"],
  [/\bMagnif\./g, "Magnification"],
  [/\bMag\./g, "Magnification"],
  [/\bRecog\b/g, "Recognition"],
  [/\bCont\./g, "Continuous"],
  [/\bRegist\./g, "Registered"],
  [/\bStd\./g, "Standard"],
  [/\bCapt\./g, "Capture"],
  [/\bSbj\b/g, "Subject"],
  [/\bSubj\./g, "Subject"],
  [/\bFrm\b/g, "Frame"],
  [/\bSwt\./g, "Switch"],
  [/\bTrk\b/g, "Tracking"],
  [/\bSpd\b/g, "Speed"],
  [/\bChng\b/g, "Change"],
  [/\bLvl\b/g, "Level"],
  [/\bDel\./g, "Delete"],
  [/\bAmt\b/g, "Amount"],
  [/\bAuthen\./g, "Authentication"],
  [/\bMulti\./g, "Multiple"],
  [/\bDetect\./g, "Detection"],
  [/\bCirc\./g, "Circulation"],
  [/\bRec\./g, "Rec"],
  [/\bSel\./g, "Select"],
  [/\bAdj\./g, "Adjust"],
  [/\bTemp\./g, "Temperature"],
  [/\bFluor\./g, "Fluorescent"],
  [/\bFn\b/g, "Function"],
];

// Letters a voice should spell out ("AF" is "A F", not "aff").
const SPELLED = /\b(AF-C|AF-S|AF-A|AEL|AF|MF|AE|WB|DMF|TC|UB|NR|SS|ND|DRO|HLG|PC|HDMI|USB|FTP|IP|DISP|CTRL)\b/g;

function base(label) {
  let text = String(label ?? "").replace(/[[\]]/g, "");
  for (const [pattern, replacement] of ABBREVIATIONS) text = text.replace(pattern, replacement);
  text = text
    .replace(/S&Q/g, "S and Q")
    .replace(/\s*&\s*/g, " and ")
    .replace(SPELLED, (match) => match.replace(/-/g, " ").split("").join(" ").replace(/\s+/g, " "));
  return text;
}

const tidy = (text) => text.replace(/\s+/g, " ").replace(/\s+([,.])/g, "$1").trim();

// A menu tab or item: "/" groups things ("Image Quality/Rec" -> "Image Quality and Rec").
export function sayMenuItem(label) {
  if (/^(desired setting|desired|select a menu item|an item to set)\b/i.test(String(label))) return "your option";
  return tidy(base(label).replace(/\s*\/\s*/g, " and "));
}

// An option name: "/" lists alternatives ("JPEG/HEIF" -> "JPEG or HEIF").
export function sayOption(name) {
  return tidy(base(name).replace(/\s*\/\s*/g, " or "));
}
