import { MAIN_QUESTS } from '../data';
import type { Game } from '../game/Game';
import { earnStep, questCost } from '../game/nextStep';
import { mainQuestProgress } from '../game/progression';
import { cleanFarmName, suggestFarmName } from '../game/farmName';
import { fmt } from '../core/format';
import { nameField } from './nameField';
import type { Guide, GuideTarget } from './Guide';
import { h, onTapAction, setHTML, setText, toggle } from './dom';
import { icon } from './icons';

/** Parts of the screen that join one by one while Bekir Amca introduces them. */
export type HudPart = 'gold' | 'gems' | 'dock' | 'camera' | 'season' | 'tracker';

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
  /** Line while the player can only wait. */
  wait?: string;
  /** Parts of the HUD that appear with this step. */
  opens?: HudPart[];
}

/** One new thing per step: first the hands, then the screen around them. */
const STEPS: Step[] = [
  { id: 'hello', text: 'Hoş geldin evlat! Ben Bekir, dedenin otuz yıllık kâhyasıyım. Tarla tam hasatlık, gel beraber başlayalım.', button: 'Başlayalım' },
  { id: 'harvest', quest: 'q_harvest1', text: 'Buğday baloncuğuna dokun, başakları topla.', now: '<b>Topla</b> düğmesine dokun.', wait: 'Yenisi büyüyor, birkaç saniyeye hazır olur.' },
  { id: 'ship', quest: 'q_ship1', opens: ['gold'], text: 'Buğday ambara girdi. Kamyonun üstündeki <b>Gönder</b>\'e dokun, pazara yollayalım.', now: '<b>Gönder</b>\'e dokun.', wait: 'Kamyon yola çıktı. Pazara varıp satınca altını gelir.' },
  { id: 'field3', quest: 'q_field3', text: 'İlk altınlar geldi! Tarlaya dokun ve geliştir, her hasatta daha çok buğday çıksın.', now: '<b>Geliştir</b>\'e bas. 3. seviyeye kadar gidelim.' },
  { id: 'hire', quest: 'q_hire_field', text: 'Hep elle toplanmaz. Tarlaya bir işçi al; sen oyunda yokken bile çalışır.', now: 'Personel bölümünde <b>İşe al</b>\'a dokun.' },
  { id: 'mill', quest: 'q_mill', opens: ['gems'], text: 'Unun parası buğdaydan iyidir. Haritadaki <b>Değirmen</b> tabelasına dokun.', now: '<b>İnşa et</b>\'e dokun. Buğdayı arabası kendisi taşır.' },
  { id: 'dock', opens: ['dock'], target: '.dock', text: 'Çiftlik büyüdü, menün de geldi: <b>Çiftlik</b>\'te binaların, <b>Depo</b>\'da satışın, <b>Nakliye</b>\'de kamyonların var.', button: 'Tamam' },
  { id: 'camera', opens: ['camera', 'season'], target: '.cam-ctl', text: 'Haritayı sürükleyerek gez, tekerlekle ya da iki parmakla yakınlaş. Yolunu kaybedersen alttaki düğme bütün çiftliği gösterir.', button: 'Tamam' },
  { id: 'tracker', opens: ['tracker'], target: '.tracker', text: 'Bundan sonra ne yapacağın bu kartta yazar. Dokunursan yerini gösteririm, iş bitince ödülünü de buradan alırsın.', button: 'Gerisi bende!' },
];
const OPENS = new Map(STEPS.flatMap((s, i) => (s.opens ?? []).map((p) => [p, i] as const)));
const stepAt = (id: string) => STEPS.findIndex((s) => s.id === id);

/** Bekir's praise when a story step is done, so the same line does not repeat. */
const PRAISE = ['Aferin!', 'Eline sağlık!', 'İşte böyle!', 'Harika iş!', 'Dede görse gurur duyardı!'];

/** Şükrü Dede's letter: the whole opening story on one page. */
const LETTER = `<div class="letter" role="dialog" aria-label="Şükrü Dede'nin mektubu">
  <div class="letter-stamp">${icon('sheaf')}</div>
  <h2>Sevgili torunum,</h2>
  <p>Vadideki küçük çiftliğim artık senin. Ben bir tarla, bir ambar ve eski bir kamyonla başladım, gerisi sabırdı.</p>
  <p>Sen daha ileri götür: değirmen kur, fırın aç, malını denizin ötesine yolla. Kâhyam Bekir kapıda bekliyor, sözüne kulak ver.</p>
  <p class="letter-sign">Şükrü Dede</p>
  <p class="letter-ask">Kapıdaki tabela boş duruyor, adını sen koy:</p>
  ${nameField('')}
  <button class="btn btn-green" data-act="istart">Çiftliğe git</button>
  <button class="link small" data-act="iskip">Eğitimi atla</button>
</div>`;

/**
 * First-run guidance: the letter, then Bekir Amca walks the player through the first story
 * quests with a light on the next tap. He pays each reward himself, and the screen starts
 * almost empty: parts join as he introduces them. Skippable; Settings restarts it.
 */
export class Tutorial {
  private intro = h('div', 'intro', LETTER);
  private coach = h('div', 'coach');
  private shownStep = -1;
  private aimed = '';
  private aimedAt = 0;
  private readySince = 0;
  /** Restarted on a grown farm: nothing is hidden, only the tour runs. */
  private replay = false;
  onSfx?: (n: string) => void;
  /** Brings a building into view when it is the next tap. */
  onFocus?: (id: string) => void;
  /** Pays the finished quest. */
  onClaim?: () => void;

  constructor(root: HTMLElement, private game: Game, private guide: Guide) {
    root.append(this.coach, this.intro);
    onTapAction(this.intro, (act) => {
      this.onSfx?.('click');
      const input = this.intro.querySelector<HTMLInputElement>('.name-in')!;
      if (act === 'dice') { input.value = suggestFarmName(input.value); return; }
      if (cleanFarmName(input.value)) this.game.renameFarm(input.value); // may stay empty: the top plate asks later
      input.blur();
      this.game.state.tutorial.intro = true;
      toggle(this.intro, 'show', false);
      if (act === 'iskip') this.finish(); else this.update();
    });
    onTapAction(this.coach, (act) => {
      this.onSfx?.('click');
      if (act === 'next') this.advance();
      if (act === 'skip') this.finish();
    });
    for (const el of [this.intro, this.coach]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get running() { return !this.game.state.tutorial.done; }
  /** The world is still kept quiet: no signs but the one Bekir talks about. */
  get quiet() { return this.running && !this.replay; }
  /** Whether a part of the screen has been introduced. */
  shows(part: HudPart) { return !this.quiet || this.game.state.tutorial.step >= OPENS.get(part)!; }
  /** Whether a building may show its sign. */
  showsSign(id: string) { return !this.quiet || (id === 'mill' && this.game.state.tutorial.step >= stepAt('mill')); }

  /** Starts (or resumes) the tutorial if the player has not finished it. */
  begin() {
    const s = this.game.state, t = s.tutorial;
    if (t.done) return;
    this.replay = t.step === 0 && s.quests.mainIndex > this.questIndex('q_mill') || s.prestige.count > 0;
    if (!t.intro) { this.intro.querySelector<HTMLInputElement>('.name-in')!.value = s.farmName; toggle(this.intro, 'show', true); }
    this.update();
  }

  restart() {
    this.game.state.tutorial = { intro: false, step: 0, done: false };
    this.shownStep = -1;
    this.begin();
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

  /** What Bekir says now, and how far along the player is. */
  private line(step: Step): { text: string; value: number; target: number } {
    const s = this.game.state, q = step.quest ? MAIN_QUESTS[s.quests.mainIndex] : undefined;
    const p = q ? mainQuestProgress(s)! : { value: 0, target: 0, done: false };
    // a panel or window is open: say only the next tap
    const inside = !!document.querySelector('.sheet.open, .backdrop.open');
    if (p.done) return { text: `${PRAISE[this.game.state.tutorial.step % PRAISE.length]}`, value: p.target, target: p.target };
    const cost = q ? questCost(q, s) : 0;
    if (cost > s.gold) {
      const earn = earnStep(s);
      const how = earn === 'harvest' ? 'Başakları topla.' : earn === 'ship' ? 'Ambardaki buğdayı pazara gönder.' : s.fleet.some((v) => v.phase !== 'idle') ? 'Kamyon yolda, altın gelmek üzere.' : 'Yeni başaklar büyüyor.';
      return { text: `Bunun için ${fmt(cost)} altın gerek. ${how}`, value: s.gold, target: cost };
    }
    if (step.id === 'harvest' && !Object.keys(s.buildings.wheat_field.pending).length) return { text: step.wait!, ...p };
    if (step.id === 'ship' && s.fleet.every((v) => v.phase !== 'idle')) return { text: step.wait!, ...p };
    return { text: inside && step.now ? step.now : step.text, value: p.value, target: p.target };
  }

  /** Called a few times a second. */
  update() {
    const t = this.game.state.tutorial;
    if (t.done || !t.intro) { toggle(this.coach, 'show', false); this.guide.spotlight = false; return; }
    while (t.step < STEPS.length && this.stepDone(STEPS[t.step])) t.step += 1;
    if (t.step >= STEPS.length) { this.finish(); return; }
    const step = STEPS[t.step], s = this.game.state;
    // Bekir hands over the reward himself after a moment of praise
    if (step.quest && s.quests.mainIndex === this.questIndex(step.quest) && mainQuestProgress(s)?.done) {
      const now = performance.now();
      this.readySince ||= now;
      if (now - this.readySince > 1100) { this.readySince = 0; this.onClaim?.(); return; }
    } else this.readySince = 0;

    const { text, value, target } = this.line(step);
    toggle(this.coach, 'compact', !!document.querySelector('.sheet.open, .backdrop.open'));
    const bar = target > 1, key = `${t.step}:${bar}:${text}`;
    if (key !== this.coach.dataset.key) {
      this.coach.dataset.key = key;
      setHTML(this.coach, `<div class="coach-face">${icon('bekir')}</div>
        <div class="coach-body"><b>Bekir Amca</b><p>${text}</p>
        ${bar ? '<div class="tracker-row"><div class="bar thin"><i></i></div><b class="tracker-num"></b></div>' : ''}
        <div class="coach-btns">${step.button ? `<button class="btn btn-green sm" data-act="next">${step.button}</button>` : ''}${t.step < STEPS.length - 1 ? '<button class="link" data-act="skip">Eğitimi atla</button>' : ''}<small class="coach-step">Adım ${t.step + 1}/${STEPS.length}</small></div></div>`);
      if (this.shownStep !== t.step) {
        this.shownStep = t.step;
        this.coach.classList.remove('pop'); void this.coach.offsetWidth; this.coach.classList.add('pop');
      }
    }
    if (bar) {
      this.coach.querySelector<HTMLElement>('.bar i')!.style.width = `${Math.min(100, (value / target) * 100).toFixed(1)}%`;
      setText(this.coach.querySelector('.tracker-num')!, `${fmt(value)}/${fmt(target)}`);
    }
    toggle(this.coach, 'show', true);
    this.guide.spotlight = true;
    // quest steps follow the guide; info steps light up their element (or nothing)
    const sel = step.target;
    this.guide.override = step.quest ? null : (): GuideTarget => {
      const el = sel ? document.querySelector<HTMLElement>(sel) : null;
      return el ? { el } : null;
    };
    // the camera follows the next building to tap, unless the player has something open
    const g = step.quest ? this.guide.resolve() : null, world = g && 'world' in g ? g.world : '';
    if (!world || document.querySelector('.backdrop.open')) { if (!g) this.aimed = ''; return; }
    // once per target, and again when it has slipped out of view
    const p = this.guide.worldPoint(world), now = performance.now();
    const away = !p.visible || p.x < 40 || p.x > innerWidth - 40 || p.y < 60 || p.y > innerHeight - 200;
    if (world !== this.aimed || (away && now - this.aimedAt > 4000)) { this.aimed = world; this.aimedAt = now; this.onFocus?.(world); }
  }
}
