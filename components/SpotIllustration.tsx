export type IllustrationName =
  | "pulse-radio"
  | "capsule-lab"
  | "clinical-cassette"
  | "treasure-calc"
  | "radar-scope"
  | "peer-scales"
  | "bio-atlas"
  | "filing-cabinet";

export function SpotIllustration({
  name,
  className = "spot-art",
}: {
  name: IllustrationName;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 136 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {name === "pulse-radio" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Soft ambient backdrop halo */}
          <ellipse cx="68" cy="54" rx="52" ry="34" fill="var(--accent-mark)" opacity="0.1" />
          {/* Cute over-ear studio headphones resting behind/above radio */}
          <path
            d="M36 44C36 22 50 11 68 11C86 11 100 22 100 44"
            stroke="currentColor"
            strokeWidth="2.4"
            opacity="0.88"
          />
          <path
            d="M42 40C42 25 53 16 68 16C83 16 94 25 94 40"
            stroke="#34d399"
            strokeWidth="2"
            strokeDasharray="3 4"
            opacity="0.7"
          />
          {/* Left & right cushioned earcups */}
          <rect x="27" y="37" width="12" height="22" rx="6" fill="#60a5fa" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.8" />
          <rect x="97" y="37" width="12" height="22" rx="6" fill="#f472b6" fillOpacity="0.26" stroke="currentColor" strokeWidth="1.8" />
          {/* Retro portable radio + cassette deck body */}
          <rect x="38" y="34" width="60" height="44" rx="10" fill="var(--surface)" stroke="currentColor" strokeWidth="1.9" />
          {/* Radio antenna */}
          <path d="M84 34L98 18" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="99.5" cy="16.5" r="2.6" fill="#fbbf24" stroke="currentColor" strokeWidth="1.5" />
          {/* Glowing cassette window & reels */}
          <rect x="46" y="42" width="32" height="17" rx="4.5" fill="#34d399" fillOpacity="0.18" stroke="#34d399" strokeWidth="1.6" />
          <circle cx="55" cy="50.5" r="4" fill="var(--canvas)" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="69" cy="50.5" r="4" fill="var(--canvas)" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="55" cy="50.5" r="1.2" fill="#34d399" />
          <circle cx="69" cy="50.5" r="1.2" fill="#34d399" />
          <path d="M59 50.5H65" stroke="currentColor" strokeWidth="1.3" opacity="0.6" />
          {/* Tactile tuner knobs & speaker grille */}
          <circle cx="88" cy="46.5" r="4.5" fill="#fbbf24" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.5" />
          <path d="M88 46.5L90.5 44" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="88" cy="57.5" r="3" fill="#34d399" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.4" />
          {/* Bottom tape buttons */}
          <rect x="46" y="65" width="7" height="5" rx="2" fill="#34d399" fillOpacity="0.45" stroke="currentColor" strokeWidth="1.3" />
          <rect x="56" y="65" width="7" height="5" rx="2" fill="#60a5fa" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.3" />
          <rect x="66" y="65" width="7" height="5" rx="2" fill="#fbbf24" fillOpacity="0.4" stroke="currentColor" strokeWidth="1.3" />
          <path d="M80 67.5H91" stroke="currentColor" strokeWidth="1.5" opacity="0.65" />
          {/* Tape ribbon flowing out as an upward stock sparkline */}
          <path
            d="M101 66C108 66 111 58 115 55C119 52 122 57 126 48C128 43 130 41 132 39"
            stroke="#34d399"
            strokeWidth="2.1"
          />
          <circle cx="132" cy="39" r="2.4" fill="#34d399" />
          {/* Playful editorial sparkles */}
          <path d="M18 27V33M15 30H21" stroke="#fbbf24" strokeWidth="1.7" />
          <path d="M116 24V29M113.5 26.5H118.5" stroke="#34d399" strokeWidth="1.6" />
          <circle cx="21" cy="70" r="2.2" fill="#60a5fa" opacity="0.7" />
        </g>
      )}

      {name === "capsule-lab" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="68" cy="54" rx="48" ry="31" fill="var(--accent-mark)" opacity="0.1" />
          {/* Bubbling Erlenmeyer flask */}
          <path
            d="M44 20H62M48 20V38L34 68C32 72 35 76 40 76H66C71 76 74 72 72 68L58 38V20"
            fill="var(--surface)"
            stroke="currentColor"
            strokeWidth="1.9"
          />
          <path
            d="M39 58C46 54 55 61 67 56L71 67C72 70 70 73 66 73H40C36 73 34 70 35 67L39 58Z"
            fill="#34d399"
            fillOpacity="0.34"
          />
          <circle cx="49" cy="65" r="2.2" fill="#34d399" />
          <circle cx="57" cy="61" r="1.8" fill="#6ee7b7" />
          <circle cx="53" cy="30" r="2.2" fill="#60a5fa" opacity="0.75" />
          <circle cx="58" cy="13" r="2.6" fill="#34d399" opacity="0.65" />
          {/* Cute tilted two-tone pill capsule */}
          <g transform="translate(88 46) rotate(-28)">
            <rect x="-18" y="-10" width="36" height="20" rx="10" fill="var(--surface)" stroke="currentColor" strokeWidth="1.9" />
            <path d="M0 -10H8A10 10 0 0 1 8 10H0Z" fill="#fbbf24" fillOpacity="0.42" />
            <path d="M0 -10V10" stroke="currentColor" strokeWidth="1.7" />
            <path d="M-11 -3H-5" stroke="#34d399" strokeWidth="1.8" />
          </g>
          {/* Patent protection mini shield */}
          <path
            d="M96 58L108 62V70C108 76.5 102.5 81 96 83.5C89.5 81 84 76.5 84 70V62L96 58Z"
            fill="#34d399"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path d="M91.5 70.5L94.8 73.8L101 67" stroke="#34d399" strokeWidth="2" />
          {/* Sparkles */}
          <path d="M23 36V41M20.5 38.5H25.5" stroke="#fbbf24" strokeWidth="1.6" />
          <circle cx="114" cy="27" r="2.4" fill="#f472b6" opacity="0.7" />
        </g>
      )}

      {name === "clinical-cassette" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="68" cy="52" rx="50" ry="32" fill="#60a5fa" opacity="0.09" />
          {/* Clinical study clipboard */}
          <rect x="28" y="18" width="46" height="62" rx="8" fill="var(--surface)" stroke="currentColor" strokeWidth="1.9" />
          <rect x="42" y="13" width="18" height="9" rx="4" fill="#34d399" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.6" />
          {/* Phase 1 -> 2 -> 3 progress dots */}
          <path d="M38 35H64" stroke="currentColor" strokeWidth="1.4" opacity="0.35" />
          <circle cx="39" cy="35" r="3.5" fill="#34d399" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="51" cy="35" r="3.5" fill="#fbbf24" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="63" cy="35" r="3.5" fill="#60a5fa" stroke="currentColor" strokeWidth="1.4" />
          {/* Checklist rows */}
          <path d="M37 48H63M37 56H57M37 64H61" stroke="currentColor" strokeWidth="1.7" opacity="0.7" />
          {/* Retro cassette data tape overlapping bottom-right */}
          <rect x="64" y="45" width="48" height="33" rx="6" fill="var(--surface)" stroke="currentColor" strokeWidth="1.9" />
          <rect x="70" y="51" width="36" height="12" rx="3" fill="#60a5fa" fillOpacity="0.22" stroke="#60a5fa" strokeWidth="1.5" />
          <circle cx="79" cy="57" r="3.5" fill="var(--canvas)" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="97" cy="57" r="3.5" fill="var(--canvas)" stroke="currentColor" strokeWidth="1.4" />
          <path d="M83 57H93" stroke="currentColor" strokeWidth="1.3" opacity="0.6" />
          <path d="M74 71H102" stroke="#34d399" strokeWidth="2.2" />
          {/* Milestone flag & sparkle */}
          <path d="M96 18V38" stroke="currentColor" strokeWidth="1.8" />
          <path d="M96 19L112 24L96 29Z" fill="#f472b6" fillOpacity="0.45" stroke="currentColor" strokeWidth="1.5" />
          <path d="M19 52V57M16.5 54.5H21.5" stroke="#34d399" strokeWidth="1.6" />
        </g>
      )}

      {name === "treasure-calc" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="68" cy="52" rx="50" ry="33" fill="var(--accent-mark)" opacity="0.1" />
          {/* Retro pocket calculator */}
          <rect x="26" y="18" width="46" height="60" rx="9" fill="var(--surface)" stroke="currentColor" strokeWidth="1.9" />
          <rect x="33" y="25" width="32" height="13" rx="3.5" fill="#34d399" fillOpacity="0.25" stroke="#34d399" strokeWidth="1.5" />
          <path d="M49 31.5H60" stroke="#34d399" strokeWidth="1.8" />
          {/* Cute tactile buttons */}
          <circle cx="38" cy="47" r="3.2" fill="#60a5fa" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="49" cy="47" r="3.2" fill="var(--secondary-surface)" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="60" cy="47" r="3.2" fill="#fbbf24" fillOpacity="0.4" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="38" cy="58" r="3.2" fill="var(--secondary-surface)" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="49" cy="58" r="3.2" fill="var(--secondary-surface)" stroke="currentColor" strokeWidth="1.3" />
          <rect x="56.5" y="55" width="7" height="16" rx="3.5" fill="#34d399" fillOpacity="0.48" stroke="currentColor" strokeWidth="1.3" />
          <rect x="34.5" y="66" width="18" height="5.5" rx="2.7" fill="var(--secondary-surface)" stroke="currentColor" strokeWidth="1.3" />
          {/* Stacked gold coins */}
          <ellipse cx="95" cy="72" rx="15" ry="5.5" fill="#fbbf24" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.7" />
          <ellipse cx="95" cy="65" rx="15" ry="5.5" fill="#fbbf24" fillOpacity="0.38" stroke="currentColor" strokeWidth="1.7" />
          <ellipse cx="95" cy="58" rx="15" ry="5.5" fill="#fbbf24" fillOpacity="0.45" stroke="currentColor" strokeWidth="1.7" />
          {/* Decision-tree sprout rising out of the coins */}
          <path d="M95 55V35" stroke="#34d399" strokeWidth="2.1" />
          <path d="M95 42L83 31M95 39L108 28" stroke="#34d399" strokeWidth="1.9" />
          <circle cx="82" cy="30" r="4.5" fill="#60a5fa" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="95" cy="24" r="5" fill="#34d399" fillOpacity="0.45" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="109" cy="27" r="4.5" fill="#f472b6" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.5" />
          {/* Sparkle */}
          <path d="M116 47V52M113.5 49.5H118.5" stroke="#fbbf24" strokeWidth="1.6" />
        </g>
      )}

      {name === "radar-scope" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="68" cy="54" rx="48" ry="31" fill="#a78bfa" opacity="0.1" />
          {/* Tabletop radar dish */}
          <path d="M40 78H78" stroke="currentColor" strokeWidth="2" />
          <path d="M59 78V60" stroke="currentColor" strokeWidth="2" />
          <path
            d="M42 36C35 50 42 64 56 67C70 70 81 61 82 52L42 36Z"
            fill="#a78bfa"
            fillOpacity="0.28"
            stroke="currentColor"
            strokeWidth="1.9"
          />
          <path d="M62 50L74 37" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="75.5" cy="35.5" r="3" fill="#34d399" stroke="currentColor" strokeWidth="1.5" />
          {/* Radar signal arcs */}
          <path d="M84 31C89 34 92 39 92 45" stroke="#34d399" strokeWidth="1.7" opacity="0.85" />
          <path d="M90 23C98 28 102 36 102 45" stroke="#34d399" strokeWidth="1.6" opacity="0.5" />
          {/* Floating constellation stars */}
          <path d="M107 24L109 29L114 31L109 33L107 38L105 33L100 31L105 29Z" fill="#fbbf24" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="96" cy="64" r="3" fill="#60a5fa" opacity="0.8" />
          <circle cx="28" cy="28" r="2.4" fill="#f472b6" opacity="0.7" />
        </g>
      )}

      {name === "peer-scales" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="68" cy="54" rx="48" ry="31" fill="var(--accent-mark)" opacity="0.1" />
          {/* Balance beam & pillar */}
          <path d="M52 78H84M68 78V26" stroke="currentColor" strokeWidth="2" />
          <path d="M34 34L102 28" stroke="currentColor" strokeWidth="2" />
          <circle cx="68" cy="31" r="4" fill="#fbbf24" stroke="currentColor" strokeWidth="1.6" />
          {/* Left vial pan */}
          <path d="M38 34L31 54H45L38 34Z" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
          <path d="M26 54C26 60 31 64 38 64C45 64 50 60 50 54H26Z" fill="#60a5fa" fillOpacity="0.34" stroke="currentColor" strokeWidth="1.8" />
          <rect x="34" y="42" width="8" height="12" rx="4" fill="#60a5fa" fillOpacity="0.55" stroke="currentColor" strokeWidth="1.4" />
          {/* Right vial pan */}
          <path d="M98 28L91 48H105L98 28Z" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
          <path d="M86 48C86 54 91 58 98 58C105 58 110 54 110 48H86Z" fill="#34d399" fillOpacity="0.34" stroke="currentColor" strokeWidth="1.8" />
          <rect x="94" y="36" width="8" height="12" rx="4" fill="#34d399" fillOpacity="0.55" stroke="currentColor" strokeWidth="1.4" />
          {/* Sparkle */}
          <path d="M68 13V18M65.5 15.5H70.5" stroke="#34d399" strokeWidth="1.7" />
        </g>
      )}

      {name === "bio-atlas" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="68" cy="50" rx="48" ry="32" fill="#34d399" opacity="0.1" />
          {/* Friendly globe */}
          <circle cx="68" cy="48" r="26" fill="var(--surface)" stroke="currentColor" strokeWidth="1.9" />
          <ellipse cx="68" cy="48" rx="12" ry="26" stroke="currentColor" strokeWidth="1.4" opacity="0.45" />
          <path d="M43 42H93M44 55H92" stroke="currentColor" strokeWidth="1.3" opacity="0.35" />
          {/* Glowing orbit ring */}
          <ellipse
            cx="68"
            cy="48"
            rx="42"
            ry="13"
            transform="rotate(-16 68 48)"
            stroke="#34d399"
            strokeWidth="1.8"
            strokeDasharray="4 4"
          />
          {/* Heartbeat ECG line across center */}
          <path
            d="M46 48H57L62 38L68 58L74 44L78 48H90"
            stroke="#34d399"
            strokeWidth="2.2"
          />
          {/* Orbiting cellular nodes */}
          <circle cx="106" cy="36" r="4.5" fill="#fbbf24" fillOpacity="0.55" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="29" cy="60" r="3.8" fill="#f472b6" fillOpacity="0.5" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="96" cy="70" r="2.6" fill="#60a5fa" opacity="0.8" />
        </g>
      )}

      {name === "filing-cabinet" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="68" cy="54" rx="46" ry="30" fill="#fbbf24" opacity="0.09" />
          {/* Stacked SEC filing binders */}
          <rect x="34" y="24" width="60" height="17" rx="4.5" fill="#60a5fa" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
          <rect x="38" y="43" width="60" height="17" rx="4.5" fill="#34d399" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.8" />
          <rect x="32" y="62" width="62" height="17" rx="4.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.8" />
          {/* Spine labels */}
          <path d="M44 32.5H68M48 51.5H72M42 70.5H66" stroke="currentColor" strokeWidth="1.7" opacity="0.7" />
          <circle cx="84" cy="32.5" r="2.4" fill="#60a5fa" />
          <circle cx="88" cy="51.5" r="2.4" fill="#34d399" />
          <circle cx="83" cy="70.5" r="2.4" fill="#fbbf24" />
          {/* Official emerald check badge */}
          <circle cx="101" cy="30" r="10" fill="#34d399" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.8" />
          <path d="M96.5 30L99.5 33L106 26.5" stroke="#34d399" strokeWidth="2.1" />
        </g>
      )}
    </svg>
  );
}
