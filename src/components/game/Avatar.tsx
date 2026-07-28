type AvatarProps = {
  seed: string;
  size?: number;
  label?: string;
};

export const characterOptions = [
  { id: "atlas", name: "Atlas" }, { id: "momo", name: "Momo" },
  { id: "peach", name: "Peach" }, { id: "mint", name: "Mint" },
  { id: "sunny", name: "Sunny" }, { id: "violet", name: "Violet" },
  { id: "coral", name: "Coral" }, { id: "sky", name: "Sky" },
  { id: "tangerine", name: "Tangerine" }, { id: "navy", name: "Navy" },
  { id: "berry", name: "Berry" }, { id: "lime", name: "Lime" },
] as const;

export type CharacterId = typeof characterOptions[number]["id"];

type CharacterStyle = {
  skin: string; hair: string; shirt: string; shirtDark: string; ring: string; accent: string;
  hairStyle: number; accessory: number; smile: boolean;
};

const styles: CharacterStyle[] = [
  { skin: "#F8C9A7", hair: "#20223D", shirt: "#5D54E8", shirtDark: "#4035BB", ring: "#DED8FF", accent: "#FFCC47", hairStyle: 0, accessory: 0, smile: true },
  { skin: "#F2B98D", hair: "#563126", shirt: "#EF835B", shirtDark: "#C95A41", ring: "#FFE0CE", accent: "#FFCF64", hairStyle: 1, accessory: 1, smile: true },
  { skin: "#E9A97C", hair: "#233A35", shirt: "#38B989", shirtDark: "#218866", ring: "#CFF2E2", accent: "#F7C445", hairStyle: 2, accessory: 2, smile: true },
  { skin: "#9B5C41", hair: "#271D29", shirt: "#F2B740", shirtDark: "#CD8E1D", ring: "#FFE9B7", accent: "#FFF3B7", hairStyle: 3, accessory: 3, smile: false },
  { skin: "#F7CDAF", hair: "#633A56", shirt: "#EF75A5", shirtDark: "#C94E7B", ring: "#FFD6E7", accent: "#FFF0B1", hairStyle: 4, accessory: 4, smile: true },
  { skin: "#D7986D", hair: "#1F293D", shirt: "#735BE6", shirtDark: "#4E39B6", ring: "#DDD6FF", accent: "#8DE1FF", hairStyle: 5, accessory: 5, smile: true },
  { skin: "#F1B78F", hair: "#4C2A31", shirt: "#FF666A", shirtDark: "#D94354", ring: "#FFD9D9", accent: "#FFD467", hairStyle: 6, accessory: 6, smile: true },
  { skin: "#D59B73", hair: "#292C47", shirt: "#4C9AF0", shirtDark: "#2872C8", ring: "#D3EAFF", accent: "#B8F0FF", hairStyle: 7, accessory: 7, smile: false },
  { skin: "#E5AD82", hair: "#5D3B20", shirt: "#F2A13A", shirtDark: "#D8791C", ring: "#FFE5B9", accent: "#4CCB83", hairStyle: 8, accessory: 0, smile: true },
  { skin: "#B9714D", hair: "#1E2036", shirt: "#30427E", shirtDark: "#1D2959", ring: "#D6DAFF", accent: "#7FA4FF", hairStyle: 9, accessory: 1, smile: false },
  { skin: "#F6C09E", hair: "#442E54", shirt: "#9A5BE5", shirtDark: "#6936B7", ring: "#E8D5FF", accent: "#FFB4DC", hairStyle: 10, accessory: 2, smile: true },
  { skin: "#B96D4E", hair: "#253629", shirt: "#77C750", shirtDark: "#4B983B", ring: "#D8F1C8", accent: "#FFE171", hairStyle: 11, accessory: 3, smile: true },
];

function hashSeed(seed: string) {
  return [...seed].reduce((value, character) => ((value << 5) - value + character.charCodeAt(0)) | 0, 0) >>> 0;
}

function Hair({ style, color }: { style: number; color: string }) {
  const key = style % 6;
  if (key === 0) return <path d="M22 52c-1-28 11-43 30-43 19 0 31 14 28 42-7-9-16-15-27-17-8 8-19 13-31 14Z" fill={color} />;
  if (key === 1) return <><path d="M24 53c-3-28 10-44 29-44 19 0 31 15 28 43-8-9-17-14-28-16-8 7-18 12-29 13Z" fill={color} /><circle cx="23" cy="48" r="13" fill={color} /><circle cx="80" cy="48" r="13" fill={color} /></>;
  if (key === 2) return <><path d="M23 50c0-27 12-42 30-42s30 15 28 43c-8-8-17-13-29-14-10 0-20 5-29 13Z" fill={color} /><path d="M22 49c-10 17-3 36 10 42l8-13c-8-7-10-19-5-30Zm60 0c10 17 3 36-10 42l-8-13c8-7 10-19 5-30Z" fill={color} /></>;
  if (key === 3) return <><path d="M23 51c-2-27 11-43 30-43 18 0 30 15 27 43-9-9-18-13-29-14-9 0-19 5-28 14Z" fill={color} /><path d="M27 23c11-13 34-14 45 1-11 0-18 5-25 10-7-6-13-9-20-11Z" fill={color} opacity=".92" /></>;
  if (key === 4) return <><path d="M22 51c-2-27 11-43 30-43 19 0 31 15 28 44-8-9-17-14-29-16-8 8-19 12-29 15Z" fill={color} /><path d="M20 42c-13-9-19 9-7 20l12-6Z" fill={color} /><path d="M81 42c13-9 19 9 7 20l-12-6Z" fill={color} /></>;
  return <path d="M23 51c-1-28 12-43 30-43 19 0 30 15 28 44-8-10-18-15-29-16-9 8-19 12-29 15Z" fill={color} />;
}

function Accessory({ type, accent }: { type: number; accent: string }) {
  switch (type % 8) {
    case 0: return <path d="M25 34c10-13 39-16 54 1l-6 8c-14-9-33-8-46 2Z" fill={accent} />;
    case 1: return <><path d="M26 38c13-8 34-8 48 0l-2 7c-14-5-30-5-44 0Z" fill={accent} /><circle cx="49" cy="37" r="3" fill="#fff" /></>;
    case 2: return <><path d="M74 25c11-8 17 2 10 12l-10 5-6-9Z" fill={accent} /><circle cx="80" cy="28" r="3" fill="#fff6be" /></>;
    case 3: return <><circle cx="37" cy="54" r="9" fill="none" stroke="#3C3768" strokeWidth="3" /><circle cx="64" cy="54" r="9" fill="none" stroke="#3C3768" strokeWidth="3" /><path d="M46 54h9" stroke="#3C3768" strokeWidth="3" /></>;
    case 4: return <path d="M27 35c12-9 37-9 49 0l-5 8c-12-5-27-5-39 0Z" fill={accent} opacity=".92" />;
    case 5: return <path d="m76 27 5 8 9 2-8 5-2 9-6-8-9-2 8-5Z" fill={accent} />;
    case 6: return <path d="M27 35c10-11 37-13 49 0l-5 8c-13-7-28-7-40 0Z" fill={accent} />;
    default: return <path d="M22 38c9-8 19-10 31-10 12 0 21 2 29 10l-4 7H26Z" fill={accent} />;
  }
}

export function Avatar({ seed, size = 28, label }: AvatarProps) {
  const hash = hashSeed(seed || label || "sketchfy");
  const directIndex = characterOptions.findIndex((character) => character.id === seed);
  const variant = directIndex >= 0 ? directIndex : hash % styles.length;
  const style = styles[variant];
  const text = (label ?? seed).replace(/\s+/g, "").slice(0, 2).toUpperCase() || "?";

  return <span className="avatar-dot atlas-character" style={{ width: size, height: size }} aria-label={label ?? "player"} title={label}>
    <svg viewBox="0 0 104 104" role="img" aria-hidden="true">
      <defs><linearGradient id={`shirt-${variant}`} x1="32" y1="66" x2="72" y2="104" gradientUnits="userSpaceOnUse"><stop stopColor={style.shirt} /><stop offset="1" stopColor={style.shirtDark} /></linearGradient></defs>
      <circle cx="52" cy="52" r="51" fill={style.ring} />
      <circle cx="52" cy="52" r="46" fill="#fff" />
      <path d="M16 104c1-24 13-37 36-37s35 13 36 37" fill={`url(#shirt-${variant})`} />
      <path d="M31 76c6 8 13 11 21 11s16-3 22-11v28H31Z" fill={`url(#shirt-${variant})`} />
      <path d="M43 78h18l-9 10Z" fill="#fff" opacity=".86" />
      <ellipse cx="52" cy="51" rx="25" ry="31" fill={style.skin} />
      <Hair style={style.hairStyle} color={style.hair} />
      <Accessory type={style.accessory} accent={style.accent} />
      <ellipse cx="42" cy="55" rx="3.4" ry="4.3" fill="#27243d" />
      <ellipse cx="62" cy="55" rx="3.4" ry="4.3" fill="#27243d" />
      <circle cx="43" cy="54" r="1.1" fill="#fff" /><circle cx="63" cy="54" r="1.1" fill="#fff" />
      <path d={style.smile ? "M43 67c5 5 13 5 18 0" : "M44 69c5-2 11-2 16 0"} fill="none" stroke="#C86B6B" strokeWidth="2.8" strokeLinecap="round" />
      <ellipse cx="34" cy="64" rx="5" ry="3" fill="#EE9B9B" opacity=".38" /><ellipse cx="70" cy="64" rx="5" ry="3" fill="#EE9B9B" opacity=".38" />
      {variant % 3 === 0 ? <path d="m84 16 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill={style.accent} /> : null}
    </svg>
    <span className="avatar-fallback">{text}</span>
  </span>;
}
