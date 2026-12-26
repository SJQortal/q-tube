import {
  AudioLines,
  AudioWaveform,
  Church,
  Clapperboard,
  CloudMoon,
  Cpu,
  Disc,
  Disc3,
  Flame,
  Flower2,
  Globe,
  Guitar,
  House,
  KeyboardMusic,
  Leaf,
  Mic,
  MicVocal,
  Moon,
  Orbit,
  Piano,
  Sparkles,
  Sun,
  TreePalm,
  Wheat,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { MusicGenre } from '../../lib/music/genres';

const ICONS: Record<MusicGenre, LucideIcon> = {
  pop: Sparkles,
  rock: Guitar,
  metal: Flame,
  punk: Zap,
  alternative: Disc3,
  electronic: AudioWaveform,
  house: House,
  techno: Cpu,
  trance: Orbit,
  ambient: CloudMoon,
  hiphop: Mic,
  rnb: MicVocal,
  funk: Disc,
  jazz: KeyboardMusic,
  blues: Moon,
  classical: Piano,
  country: Wheat,
  folk: Leaf,
  reggae: TreePalm,
  latin: Sun,
  world: Globe,
  christian: Church,
  meditation: Flower2,
  soundtrack: Clapperboard,
  other: AudioLines,
};

export function GenreIcon({
  genre,
  className,
}: {
  genre: MusicGenre;
  className?: string;
}) {
  const Icon = ICONS[genre];
  return <Icon className={className} aria-hidden="true" />;
}
