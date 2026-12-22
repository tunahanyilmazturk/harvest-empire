import { MAIN_QUESTS } from '../data';
import type { Game } from '../game/Game';
import { mainQuestProgress } from '../game/progression';
import type { Guide, GuideTarget } from './Guide';
import { h, onTapAction, setHTML, toggle } from './dom';
import { icon } from './icons';

interface Step {
  id: string;
  /** Bekir Amca's line. */
  text: string;
  /** Story quest this step waits for; the guide points at its next tap. */
  quest?: string;
  /** Element to light up on an info step. */
  target?: string;
  /** Info steps move on with this button. */
  button?: string;
  /** Shorter line once the right panel or window is open: just the next tap. */
  now?: string;
}

const STEPS: Step[] = [
  { id: 'hello', text: 'Ben Bekir, Şükrü Dede\'nin kâhyasıyım. Otuz yıl bu toprağı birlikte sürdük. Haydi, çiftliği yeniden ayağa kaldıralım!', button: 'Başlayalım' },
  { id: 'harvest', quest: 'q_harvest1', text: 'Başaklar olgunlaştı! Tarlanın üstündeki buğday baloncuğuna üç kez dokun.', now: 'Paneldeki <b>Topla</b> düğmesi de olur. Üç kez topla.' },
  { id: 'ship', quest: 'q_ship1', text: 'Buğday ambarda birikti. Alttaki <b>Nakliye</b> düğmesine dokun, kamyonu pazara gönderelim.', now: 'Şimdi <b>Gönder</b>\'e dokun. Kamyon Ambar\'ın rampasında yüklenir, pazarda satar; altın satışta gelir.' },
  { id: 'wallet', target: '.wallet', text: 'İlk satışın hayırlı olsun! Altınların burada birikir. Elmaslar görevlerden gelir, mağazada işe yarar.', button: 'Anladım' },
  { id: 'field3', quest: 'q_field3', text: 'Kazandığın altınla tarlayı geliştir: tarlaya dokun, <b>Geliştir</b>\'e bas. Her seviye daha çok buğday demek.', now: '<b>Geliştir</b>\'e bas. Tarla 3. seviyeye çıkınca görev tamam.' },
  { id: 'upgrades', quest: 'q_upgrades10', text: 'On geliştirme daha! Ambar ve Kasaba Pazarı da geliştirilir; pazar her seviyede fiyatı artırır.', now: '<b>Geliştir</b>\'i basılı tutarsan art arda alır.' },
  { id: 'hire', quest: 'q_hire_field', text: 'Şimdi en önemlisi: tarlaya bir işçi al. O hasat eder, sen çiftliği büyütürsün; sen oyunda yokken bile çalışır.', now: 'Personel bölümünde <b>İşe al</b>\'a dokun. Altın yetmezse biraz daha hasat et.' },
  { id: 'mill', quest: 'q_mill', text: 'Buğdayı una çevirirsek çok daha pahalıya satarız. Haritadaki <b>Değirmen</b> tabelasına dokun.', now: '<b>İnşa et</b>\'e dokun. Değirmenin arabası buğdayı tarladan kendisi getirir.' },
  { id: 'dock', target: '.dock', text: 'Nakliye\'yi zaten kullandın. <b>Çiftlik</b> bütün binalarını sokak sokak gösterir, <b>Depo</b> satışı yönetir. Çiftlik büyüdükçe menüye Siparişler ve Harita da eklenir.', button: 'Tamam' },
  { id: 'camera', target: '.cam-ctl', text: 'Haritayı sürükleyerek gez, tekerlekle ya da iki parmakla yakınlaş. Bu düğmeler kamerayı döndürür, sonuncusu bütün çiftliği gösterir.', button: 'Tamam' },
  { id: 'tracker', target: '.tracker', text: 'Görev kartı her zaman sıradaki işi söyler. Takılırsan karttaki <b>Göster</b>\'e dokun, nereye basacağını gösteririm. Gerisi sende!', button: 'Hadi bakalım' },
];

/** Bekir's praise when a story step is done, so the same line does not repeat. */
const PRAISE = ['Aferin!', 'Eline sağlık!', 'İşte böyle!', 'Harika iş!', 'Dede görse gurur duyardı!'];

/** Whether an element is on screen and not faded out (the tracker hides under phone panels). */
function shown(el: Element | null): boolean {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).opacity !== '0';
}

/** Opening story pages. */
const PAGES: { icon: string; art: string[]; title: string; text: string }[] = [
  { icon: 'scroll', art: [], title: 'Bir mektup', text: 'Sevgili torunum, vadideki küçük çiftliğimi sana bırakıyorum. Toprak cömerttir; emek verene karşılığını verir. Bekir Amca sana yol gösterecek.<br><i>Şükrü Dede</i>' },
  { icon: 'trophy', art: ['wheat', 'cow', 'factory', 'ship', 'map'], title: 'Amacın', text: 'Küçük bir tarlayla başla, <b>Tarım Hanedanı</b>\'na ulaş. Altı aşama, onlarca bina, uzak ülkelere uzanan ticaret ve on iki bölgelik bir harita seni bekliyor.' },
  { icon: 'chart', art: ['wheat', 'flour', 'bread', 'truck', 'coin'], title: 'Nasıl oynanır?', text: 'Tarlada <b>üret</b>, değirmende <b>işle</b>, ambarda <b>depola</b>, kamyonla <b>taşı</b> ve pazarda <b>sat</b>. Kazandığınla geliştir, işçi alıp <b>otomatikleştir</b>, yeni topraklara <b>genişle</b>.' },
  { icon: 'bekir', art: [], title: 'Yalnız değilsin', text: 'Bekir Amca dedenin en eski yardımcısı. İlk adımlarda yanında olacak; sonra da sol üstteki görev kartı her zaman sıradaki işi gösterir.' },
];

const ART_ICON: Record<string, string> = { cow: 'milk', factory: 'hammer' };

/**
 * First-run guidance: the opening story, then Bekir Amca walks the player through the
 * first story quests with a spotlight on the next tap. Skippable; Settings restarts it.
 */
export class Tutorial {
  private intro = h('div', 'intro');
  private coach = h('div', 'coach');
  private page = 0;
  private shownStep = -1;
  onSfx?: (n: string) => void;
  /** Frames a building when a step about it begins. */
  onFocus?: (id: string) => void;

  constructor(root: HTMLElement, private game: Game, private guide: Guide) {
    root.append(this.coach, this.intro);
    onTapAction(this.intro, (act) => this.introAction(act));
    onTapAction(this.coach, (act) => {
      if (act === 'next') { this.onSfx?.('click'); this.advance(); }
      if (act === 'skip') { this.onSfx?.('click'); this.finish(); }
    });
    for (const el of [this.intro, this.coach]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get running() { return !this.game.state.tutorial.done; }

  /** Starts (or resumes) the tutorial if the player has not finished it. */
  begin() {
    const t = this.game.state.tutorial;
    if (t.done) return;
    if (!t.intro) { this.page = 0; this.renderIntro(); toggle(this.intro, 'show', true); }
    this.update();
  }

  restart() {
    this.game.state.tutorial = { intro: false, step: 0, done: false };
    this.shownStep = -1;
    this.begin();
  }

  private introAction(act: string) {
    this.onSfx?.('click');
    if (act === 'inext') { this.page = Math.min(PAGES.length - 1, this.page + 1); this.renderIntro(); }
    if (act === 'iprev') { this.page = Math.max(0, this.page - 1); this.renderIntro(); }
    if (act === 'istart' || act === 'iskip') {
      this.game.state.tutorial.intro = true;
      toggle(this.intro, 'show', false);
      if (act === 'iskip') this.finish();
      else this.update();
    }
  }

  private renderIntro() {
    const p = PAGES[this.page];
    const last = this.page === PAGES.length - 1;
    const art = p.art.length
      ? `<div class="intro-chain">${p.art.map((a, i) => `${i ? '<span class="arrow">›</span>' : ''}<span class="intro-chip">${icon(ART_ICON[a] ?? a)}</span>`).join('')}</div>`
      : `<div class="intro-icon">${icon(p.icon)}</div>`;
    setHTML(this.intro, `<div class="intro-card" role="dialog" aria-label="${p.title}">
      <div class="intro-art">${art}</div>
      <h2>${p.title}</h2>
      <p>${p.text}</p>
      <div class="intro-dots">${PAGES.map((_, i) => `<i class="${i === this.page ? 'on' : ''}"></i>`).join('')}</div>
      <div class="intro-btns">
        ${this.page > 0 ? '<button class="btn btn-blue" data-act="iprev">Geri</button>' : '<button class="link" data-act="iskip">Eğitimi atla</button>'}
        ${last ? '<button class="btn btn-green" data-act="istart">Eğitimle başla</button>' : '<button class="btn btn-green" data-act="inext">İleri</button>'}
      </div>
      ${last ? '<button class="link small" data-act="iskip">Eğitimi atla, kendim keşfedeceğim</button>' : ''}
    </div>`);
  }

  private questIndex(id: string) { return MAIN_QUESTS.findIndex((q) => q.id === id); }

  /** A quest step is over once the story moved past its quest. */
  private stepDone(step: Step): boolean {
    return !!step.quest && this.game.state.quests.mainIndex > this.questIndex(step.quest);
  }

  private advance() {
    const t = this.game.state.tutorial;
    t.step += 1;
    if (t.step >= STEPS.length) this.finish();
  }

  private finish() {
    const t = this.game.state.tutorial;
    t.done = true; t.intro = true;
    toggle(this.intro, 'show', false);
    toggle(this.coach, 'show', false);
    this.guide.override = null;
    this.guide.spotlight = false;
  }

  /** Called a few times a second. */
  update() {
    const t = this.game.state.tutorial;
    if (t.done || !t.intro) { toggle(this.coach, 'show', false); this.guide.spotlight = false; return; }
    while (t.step < STEPS.length && this.stepDone(STEPS[t.step])) t.step += 1;
    if (t.step >= STEPS.length) { this.finish(); return; }
    const step = STEPS[t.step];
    const s = this.game.state;
    const ready = !!step.quest && s.quests.mainIndex === this.questIndex(step.quest) && !!mainQuestProgress(s)?.done;
    // a panel or window is open: keep the coach small and say only the next tap
    const inside = !!document.querySelector('.sheet.open, .backdrop.open');
    const tracker = shown(document.querySelector('.tracker'));
    const praise = PRAISE[t.step % PRAISE.length];
    const text = ready
      ? (document.querySelector('.backdrop.open') ? `${praise} Pencereyi kapat, sonra görev kartındaki <b>Ödülü al</b>'a dokun.`
        : tracker ? `${praise} Görev kartındaki <b>Ödülü al</b>'a dokun, sonra devam edelim.`
        : `${praise} Paneli kapat, sonra görev kartındaki <b>Ödülü al</b>'a dokun.`)
      : inside && step.now ? step.now : step.text;
    const key = `${t.step}:${text}`;
    toggle(this.coach, 'compact', inside);
    if (key !== this.coach.dataset.key) {
      this.coach.dataset.key = key;
      const dots = STEPS.map((_, i) => `<i class="${i < t.step ? 'done' : i === t.step ? 'on' : ''}"></i>`).join('');
      setHTML(this.coach, `<div class="coach-face">${icon('bekir')}</div>
        <div class="coach-body"><b>Bekir Amca</b><p>${text}</p>
        <div class="coach-btns">${step.button && !ready ? `<button class="btn btn-green sm" data-act="next">${step.button}</button>` : ''}<button class="link" data-act="skip">Eğitimi atla</button><span class="coach-dots" role="img" aria-label="Adım ${t.step + 1} / ${STEPS.length}">${dots}</span></div></div>`);
      if (this.shownStep !== t.step) {
        this.shownStep = t.step;
        this.coach.classList.remove('pop'); void this.coach.offsetWidth; this.coach.classList.add('pop');
        if (step.quest) { const g = this.guide.resolve(); if (g && 'world' in g) this.onFocus?.(g.world); }
      }
    }
    toggle(this.coach, 'show', true);
    this.guide.spotlight = true;
    // quest steps follow the guide; info steps light up their element (or nothing)
    const sel = step.target;
    this.guide.override = step.quest ? null : (): GuideTarget => {
      const el = sel ? document.querySelector<HTMLElement>(sel) : null;
      return el ? { el } : null;
    };
  }
}
