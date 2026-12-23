/**
 * Villager chatter (v0.26, pure): what a villager says in a speech bubble.
 *
 * Tapped, a villager first offers a useful tip about the farm — a building
 * whose goods wait to be collected, a cart that cannot keep up, a building
 * out of input, something worth building — and points at that building.
 * Unprompted, villagers talk about the building they are at, the weather,
 * the night, the farm's growth, or something that suits who they are.
 * Lines name buildings and goods only in the nominative, so no Turkish
 * suffix has to be guessed.
 */
import { CITY_MAP, type CityId } from '../data';
import { BUILDINGS, BUILDING_MAP, PRODUCT_MAP, seasonAt, type SeasonId } from '../data';
import type { GameState } from './state';
import { buildingStatus } from './status';
import { cartSupply, hasCart } from './systems/carts';

export type ChatStyle = 'farmer' | 'scarf' | 'elder' | 'kid';

export interface ChatContext {
  style: ChatStyle;
  /** Building the villager stands at or walks to. */
  at: string | null;
  rain: number;
  night: number;
  /** Tapped by the player (tips first) or talking on its own. */
  tap: boolean;
  /** A building finished a moment ago, if any. */
  recent?: string | null;
  /** 0..1 random numbers. */
  rand: () => number;
}

export interface ChatLine {
  text: string;
  /** Building the line is about; tapping the bubble opens it. */
  focus?: string;
}

const low = (s: string) => s.toLocaleLowerCase('tr');
const product = (p: string) => low(PRODUCT_MAP[p]?.name ?? p);
const pick = <T,>(a: T[], r: () => number): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))];

/** Tips about the farm, most useful first. */
export function farmTips(s: GameState): ChatLine[] {
  const tips: ChatLine[] = [];
  const built = BUILDINGS.filter((d) => s.buildings[d.id]?.built);
  for (const d of built) {
    const st = buildingStatus(s, d.id);
    if (st === 'full') tips.push({ text: `${d.name} doldu taştı, depoda yer kalmamış! Ambarı ya da Depo'yu büyütmek lazım.`, focus: d.id });
  }
  for (const d of built) {
    if (buildingStatus(s, d.id) === 'ready' && !s.buildings[d.id].worker) tips.push({ text: `${d.name} ürünü kapıda bekliyor. Bir işçi tutsan kendiliğinden toplanır.`, focus: d.id });
  }
  for (const d of built) {
    if (!hasCart(d.id)) continue;
    const sup = cartSupply(s, d.id);
    if (sup < 0.8) tips.push({ text: `${d.name} arabası yetişemiyor, işin yarısı yolda geçiyor. Motor ya da römork alsan açılır.`, focus: d.id });
  }
  for (const d of built) {
    if (buildingStatus(s, d.id) !== 'noInput' || !d.recipe?.inputs.length) continue;
    const b = s.buildings[d.id];
    const miss = d.recipe.inputs.find((i) => (b.input[i.product] ?? 0) < i.amount && (s.inventory[i.product] ?? 0) < i.amount);
    if (miss) tips.push({ text: `${d.name} boş duruyor, ${product(miss.product)} bekliyor.`, focus: d.id });
  }
  const cheap = BUILDINGS.filter((d) => buildingStatus(s, d.id) === 'buildable' && s.gold >= d.buildCost).sort((a, b) => a.buildCost - b.buildCost)[0];
  if (cheap) tips.push({ text: `Duydun mu? Yeni bir ${cheap.name} kurulabilirmiş. Kesende de para var!`, focus: cheap.id });
  return tips;
}

function atLines(id: string): string[] {
  const d = BUILDING_MAP[id];
  if (!d) return [];
  const out = d.recipe?.outputs[0]?.product;
  if (d.kind === 'market') return ['Pazar bugün çok kalabalık!', 'Tezgâhlar dolu, fiyatlar da fena değil.', 'Bir sepet alışveriş yaptım, kollarım koptu!'];
  if (d.kind === 'logistics') return ['Kamyonlar sabahtan beri gidip geliyor.', 'Şoför Hüseyin yine geç kaldı!'];
  if (d.kind === 'station') return ['Tren düdüğünü duyunca saatimi ayarlıyorum.', 'Şehre giden tren tıklım tıklım.'];
  if (d.kind === 'port') return ['Gemiler uzak ülkelere mal taşıyor, ne güzel.', 'Limanda martılar yine kavga ediyor.'];
  const lines = [`${d.name} bugün çok çalışkan.`, `${d.name} önünden geçmeden olmaz.`];
  if (out) lines.push(`Taze ${product(out)} almaya geldim.`, `Bu vadinin ${product(out)} gibisi yok!`);
  return lines;
}

const STYLE_LINES: Record<ChatStyle, string[]> = {
  farmer: ['Tarlada iş bitmez ki!', 'Bu yıl hasat bereketli olacak.', 'Traktörü kim aldıysa geri getirsin!'],
  scarf: ['Akşama börek açacağım, buyurun gelin.', 'Komşunun inekleri yine bizim bahçeye girmiş.', 'Pazardan yumurta almayı unuttum!'],
  elder: ['Benim gençliğimde bu vadi bomboştu.', 'Eskiden bu yolları eşekle giderdik.', 'Dizlerim yağmuru bir gün önceden bilir.'],
  kid: ['Büyüyünce kamyon şoförü olacağım!', 'Okul bitti, oyun vakti!', 'Ördekleri gördün mü? Yüzüyorlar!'],
};

const SEASON_LINES: Record<SeasonId, string[]> = {
  spring: ['Ağaçlar çiçek açmış, ne güzel kokuyor!', 'Bahar geldi, toprak uyandı.'],
  summer: ['Yaz sıcağında bir ayran iyi giderdi.', 'Çeşmenin başı ne serin!'],
  autumn: ['Yapraklar kızardı, kışa hazırlık vakti.', 'Avluyu süpür süpür, yaprak bitmiyor!'],
  winter: ['Her yer bembeyaz oldu!', 'Eldivenimi unuttum, ellerim dondu.', 'Akşama salep yapacağım, gel iç.'],
};

/** What a villager says now. */
export function villagerLine(s: GameState, c: ChatContext): ChatLine {
  if (c.tap) {
    const tips = farmTips(s);
    // mostly the most useful tip, sometimes the second, so tapping again is not the same every time
    if (tips.length) return tips[c.rand() < 0.7 || tips.length === 1 ? 0 : 1];
  }
  const pool: ChatLine[] = [];
  const add = (lines: string[], focus?: string, weight = 1) => { for (let k = 0; k < weight; k++) for (const text of lines) pool.push({ text, focus }); };
  if (c.recent && BUILDING_MAP[c.recent]) add([`Yeni ${BUILDING_MAP[c.recent].name} hayırlı olsun!`, `${BUILDING_MAP[c.recent].name} açılmış, gidip bakmalı.`], c.recent, 3);
  const season = s.settings.seasons === false ? null : seasonAt(s.stats.playSeconds ?? 0).season.id;
  if (c.rain > 0.35 && season === 'winter') add(['Lapa lapa kar yağıyor!', 'Kardan adam yapalım mı?'], undefined, 2);
  else if (c.rain > 0.35) add(['Şu yağmura bak, şemsiyesiz çıkılmıyor.', 'Yağmur tarlalara iyi gelir.', 'Islandım, sırılsıklam oldum!'], undefined, 2);
  else if (c.night > 0.6) add(['Geç oldu, eve gitmeliyim.', 'Yıldızlar ne parlak bu gece.', 'Fenerler yanınca kasaba bir başka güzel.'], undefined, 2);
  else add(['Hava ne güzel bugün!', ...(season === 'winter' ? [] : ['Güneş tam tarla havası.'])], undefined, 1);
  if (season) add(SEASON_LINES[season]);
  if (c.at) add(atLines(c.at), c.at, 2);
  add(STYLE_LINES[c.style]);
  if (s.farmName) add([`${s.farmName}, vadinin gururu!`, `Tabelayı gördüm: ${s.farmName}. Pek yakışmış!`]);
  if (s.stage >= 3) add(['Kasaba büyüdükçe büyüyor, tanıyamıyorum!', 'Yeni yollar sayesinde pazara çabuk varıyorum.']);
  if (s.stage >= 4) add(['Trafik lambası da geldi, artık şehir olduk!']);
  return pick(pool, c.rand);
}

/** Name of a building of the farm or the town. */
export const placeName = (id: string): string => (BUILDING_MAP[id] ?? CITY_MAP[id as CityId])?.name ?? '';
