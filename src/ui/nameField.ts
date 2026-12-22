import { CONFIG } from '../data';
import { icon } from './icons';

/** The farm name input with its "suggest one" button; used by the letter and the name window. */
export const nameField = (value: string) => `<div class="name-field">
  <input class="name-in" type="text" value="${value}" maxlength="${CONFIG.farmNameMax}" placeholder="Örneğin Çınaraltı Çiftliği" aria-label="Çiftliğinin adı" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">
  <button type="button" class="name-dice" data-act="dice" aria-label="İsim öner" title="İsim öner">${icon('dice')}</button></div>`;
