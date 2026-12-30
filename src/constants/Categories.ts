import { msg } from "../qt/lib/i18n.ts";

interface SubCategory {
  id: number;
  name: string;
}

interface CategoryMap {
  [key: number]: SubCategory[];
}

const sortCategory = (a: SubCategory, b: SubCategory) => {
  if (a.name === "Other") return 1;
  else if (b.name === "Other") return -1;
  else return a.name.localeCompare(b.name);
};
export const categories = [
  { id: 1, name: msg("Movies") },
  { id: 2, name: msg("Series") },
  { id: 3, name: msg("Music") },
  { id: 4, name: msg("Education") },
  { id: 5, name: msg("Lifestyle") },
  { id: 6, name: msg("Gaming") },
  { id: 7, name: msg("Technology") },
  { id: 8, name: msg("Sports") },
  { id: 9, name: msg("News & Politics") },
  { id: 10, name: msg("Cooking & Food") },
  { id: 11, name: msg("Animation") },
  { id: 12, name: msg("Science") },
  { id: 13, name: msg("Health & Wellness") },
  { id: 14, name: msg("DIY & Crafts") },
  { id: 15, name: msg("Kids & Family") },
  { id: 16, name: msg("Comedy") },
  { id: 17, name: msg("Travel & Adventure") },
  { id: 18, name: msg("Art & Design") },
  { id: 19, name: msg("Nature & Environment") },
  { id: 20, name: msg("Business & Finance") },
  { id: 21, name: msg("Personal Development") },
  { id: 22, name: msg("Religion") },
  { id: 23, name: msg("History") },
  { id: 24, name: msg("Anime") },
  { id: 25, name: msg("Cartoons") },
  { id: 26, name: msg("Qortal") },
  { id: 27, name: msg("Paranormal") },
  { id: 28, name: msg("Spirituality") },
  { id: 29, name: msg("Privacy") },
  { id: 99, name: msg("Other") },
].sort(sortCategory);

export const subCategories: CategoryMap = {
  1: [
    // Movies
    { id: 101, name: msg("Action & Adventure") },
    { id: 102, name: msg("Comedy") },
    { id: 103, name: msg("Drama") },
    { id: 104, name: msg("Fantasy & Science Fiction") },
    { id: 105, name: msg("Horror & Thriller") },
    { id: 106, name: msg("Documentaries") },
    { id: 107, name: msg("Animated") },
    { id: 108, name: msg("Family & Kids") },
    { id: 109, name: msg("Romance") },
    { id: 110, name: msg("Mystery & Crime") },
    { id: 111, name: msg("Historical & War") },
    { id: 112, name: msg("Musicals & Music Films") },
    { id: 113, name: msg("Indie Films") },
    { id: 114, name: msg("International Films") },
    { id: 115, name: msg("Biographies & True Stories") },
    { id: 199, name: msg("Other") },
  ].sort(sortCategory),
  2: [
    // Series
    { id: 201, name: msg("Dramas") },
    { id: 202, name: msg("Comedies") },
    { id: 203, name: msg("Reality & Competition") },
    { id: 204, name: msg("Documentaries & Docuseries") },
    { id: 205, name: msg("Sci-Fi & Fantasy") },
    { id: 206, name: msg("Crime & Mystery") },
    { id: 207, name: msg("Animated Series") },
    { id: 208, name: msg("Kids & Family") },
    { id: 209, name: msg("Historical & Period Pieces") },
    { id: 210, name: msg("Action & Adventure") },
    { id: 211, name: msg("Horror & Thriller") },
    { id: 212, name: msg("Romance") },
    { id: 213, name: msg("Anthologies") },
    { id: 214, name: msg("International Series") },
    { id: 215, name: msg("Miniseries") },
    { id: 299, name: msg("Other") },
  ].sort(sortCategory),
  4: [
    // Education
    { id: 400, name: msg("Tutorial") },
    { id: 401, name: msg("Qortal") },
    { id: 402, name: msg("Documentary") },
    { id: 499, name: msg("Other") },
  ].sort(sortCategory),

  24: [
    { id: 2401, name: msg("Kodomomuke") },
    { id: 2402, name: msg("Shonen") },
    { id: 2403, name: msg("Shoujo") },
    { id: 2404, name: msg("Seinen") },
    { id: 2405, name: msg("Josei") },
    { id: 2406, name: msg("Mecha") },
    { id: 2407, name: msg("Mahou Shoujo") },
    { id: 2408, name: msg("Isekai") },
    { id: 2409, name: msg("Yaoi") },
    { id: 2410, name: msg("Yuri") },
    { id: 2411, name: msg("Harem") },
    { id: 2412, name: msg("Ecchi") },
    { id: 2413, name: msg("Idol") },
    { id: 2499, name: msg("Other") },
  ].sort(sortCategory),
};
