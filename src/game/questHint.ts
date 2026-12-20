import { BUILDINGS, BUILDING_MAP, PRODUCT_MAP, STAGES } from '../data';
import type { QuestDef } from '../data';
import { fmt } from '../core/format';
import type { GameState } from './state';
import { isUnlockable } from './progression';

/** Producer building of a product. */
function producerName(product: string): string | undefined {
  return BUILDINGS.find((b) => b.recipe?.outputs.some((o) => o.product === product))?.name;
}

const lower = (s: string) => s.toLocaleLowerCase('tr');

/**
 * The "how to" line of a story quest: the quest's own `hint`, or one built from its goal.
 * With a state it also says what still blocks the quest (a locked building, the stage money).
 */
export function questHint(q: QuestDef, state?: GameState): string {
  const g = q.goal;
  const b = g.target ? BUILDING_MAP[g.target] : undefined;
  const p = g.target ? PRODUCT_MAP[g.target] : undefined;
  if (g.type === 'build' && b && state && !state.buildings[b.id]?.built) {
    const u = isUnlockable(state, b.id);
    if (!u.ok) return `${u.reason}. Sonra ${b.name} tabelasına dokun ve İnşa et'e bas.`;
  }
  if (g.type === 'stage' && state) {
    const st = STAGES.find((x) => x.id === g.amount);
    if (st && state.stage < st.id) return `Bu turda toplam ${fmt(st.earningsRequired)} altın kazanınca ${st.name} açılır. Şu an: ${fmt(state.run.earned)}. Geliştirmeye ve satmaya devam et.`;
  }
  if (q.hint) return q.hint;
  switch (g.type) {
    case 'build': return `Haritadaki ${b?.name ?? 'bina'} tabelasına dokun ve İnşa et'e bas.`;
    case 'level': return `${b?.name ?? 'Binaya'} binasına dokun ve Geliştir'e bas. Basılı tutarsan art arda geliştirir; ×10 ya da MAKS da seçebilirsin.`;
    case 'hire': return `${b?.name ?? 'Binaya'} binasına dokun, Personel bölümünde İşe al'a bas.`;
    case 'hireManager': return 'Yöneticisi açılan bir binaya dokun (gereken seviye panelde yazar), Personel bölümünde yöneticiyi işe al.';
    case 'trips': return 'Alttaki Nakliye düğmesine, sonra kamyonun Gönder düğmesine dokun. Kamyon Ambar ya da Depo rampasında yüklenir, pazarda satar. Şoför varsa kendisi gider.';
    case 'produce':
    case 'collect': return `${producerName(g.target ?? '') ?? 'Bina'} çalıştıkça ${p ? lower(p.name) : 'ürün'} üretir. Girdisi bitmesin, depo dolmasın; geliştirmek hızlandırır.`;
    case 'sell': return `${p ? p.name : 'Ürünler'} kamyonla pazara gider. Depoda satış modu Sat ya da Fazlası olsun.`;
    case 'earn': return 'Üretim ve satış sürdükçe kazanç birikir. Geliştirmek ve işçi almak hızlandırır.';
    case 'stage': return 'Kazandıkça çiftlik bir sonraki aşamaya geçer.';
    case 'upgrades': return 'Herhangi bir binaya dokun ve Geliştir\'e bas.';
    case 'orders': return 'Alttaki Siparişler düğmesine dokun. Ürünü depoda hazır olan siparişte Teslim et\'e bas.';
    case 'vehicles': return 'Nakliye Merkezi\'nde Filo sekmesinden yeni kamyonu satın al. Nakliye binasının seviyesi yetmezse önce onu geliştir.';
    case 'vehicleUpgrades': return 'Nakliye Merkezi\'nde kamyonun altındaki geliştirme düğmesine dokun.';
    case 'cartUpgrades': return 'İşleyen bir binaya dokun; paneldeki Araba bölümünden Motor ya da Römork al.';
    case 'deliveries': return 'Nakliye Merkezi\'nin Teslimat sekmesinde istenen ürün depodaysa Gönder\'e bas.';
    case 'trainTrips': return 'Depoda ürünleri Tren moduna al, sonra istasyondan treni gönder.';
    case 'voyages': return 'Depoda ürünleri İhraç moduna al ve limandan gemiyi gönder.';
    case 'contracts': return 'Siparişler penceresindeki İhracat sözleşmelerinden birini kabul et ve istenen miktarı süresinde gönder.';
    case 'regions': return 'Sağdaki harita düğmesine dokun ve sıradaki bölgeyi satın al.';
    case 'signatures': return 'Uzak bölgelerdeki imza binalarını inşa et.';
    case 'taps': return 'Binaların üstündeki ürün baloncuklarına dokun.';
    case 'prestige': return 'Çiftlik Evi\'ne dokun ve Miras düğmesine bas. Yeterince kazandıysan Altın Başak alırsın.';
    case 'sellModes': return 'Alttaki Depo düğmesine dokun ve bir ürünün satış modunu değiştir.';
    case 'crates': return 'Nehirde süzülen sandığın üstündeki etikete dokun.';
    case 'dailies': return 'Görevler penceresinin Günlük sekmesinde biten görevin Al düğmesine bas.';
    case 'achievements': return 'Görevler penceresinin Başarımlar sekmesinde dolan başarımın Al düğmesine bas.';
    case 'perks': return 'Miras penceresinin Miras Mağazası sekmesinden bir geliştirme al.';
  }
}
