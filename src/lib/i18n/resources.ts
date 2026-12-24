import ja_dictionary from "./locales/ja/dictionary.json";
import type { Language } from "./registry";
import en_account from "./locales/en/account.json";
import en_calendar from "./locales/en/calendar.json";
import en_collections from "./locales/en/collections.json";
import en_common from "./locales/en/common.json";
import en_dictionary from "./locales/en/dictionary.json";
import en_editor from "./locales/en/editor.json";
import en_home from "./locales/en/home.json";
import en_navigation from "./locales/en/navigation.json";
import en_preferences from "./locales/en/preferences.json";
import en_quicknotes from "./locales/en/quicknotes.json";
import en_study from "./locales/en/study.json";
import en_tools from "./locales/en/tools.json";
import en_transfer from "./locales/en/transfer.json";
import zhTW_account from "./locales/zh-TW/account.json";
import zhTW_calendar from "./locales/zh-TW/calendar.json";
import zhTW_collections from "./locales/zh-TW/collections.json";
import zhTW_common from "./locales/zh-TW/common.json";
import zhTW_dictionary from "./locales/zh-TW/dictionary.json";
import zhTW_editor from "./locales/zh-TW/editor.json";
import zhTW_home from "./locales/zh-TW/home.json";
import zhTW_navigation from "./locales/zh-TW/navigation.json";
import zhTW_preferences from "./locales/zh-TW/preferences.json";
import zhTW_quicknotes from "./locales/zh-TW/quicknotes.json";
import zhTW_study from "./locales/zh-TW/study.json";
import zhTW_tools from "./locales/zh-TW/tools.json";
import zhTW_transfer from "./locales/zh-TW/transfer.json";
import ja_account from "./locales/ja/account.json";
import ja_calendar from "./locales/ja/calendar.json";
import ja_common from "./locales/ja/common.json";
import ja_home from "./locales/ja/home.json";
import ja_navigation from "./locales/ja/navigation.json";
import ja_preferences from "./locales/ja/preferences.json";
import ja_quicknotes from "./locales/ja/quicknotes.json";
import ja_study from "./locales/ja/study.json";
import ko_account from "./locales/ko/account.json";
import ko_calendar from "./locales/ko/calendar.json";
import ko_common from "./locales/ko/common.json";
import ko_home from "./locales/ko/home.json";
import ko_navigation from "./locales/ko/navigation.json";
import ko_preferences from "./locales/ko/preferences.json";
import ko_quicknotes from "./locales/ko/quicknotes.json";
import ko_study from "./locales/ko/study.json";
import es_account from "./locales/es/account.json";
import es_calendar from "./locales/es/calendar.json";
import es_common from "./locales/es/common.json";
import es_home from "./locales/es/home.json";
import es_navigation from "./locales/es/navigation.json";
import es_preferences from "./locales/es/preferences.json";
import es_quicknotes from "./locales/es/quicknotes.json";
import es_study from "./locales/es/study.json";

import ja_collections from "./locales/ja/collections.json";
import ja_editor from "./locales/ja/editor.json";
import ja_tools from "./locales/ja/tools.json";
import ja_transfer from "./locales/ja/transfer.json";

import ko_collections from "./locales/ko/collections.json";
import ko_editor from "./locales/ko/editor.json";
import ko_tools from "./locales/ko/tools.json";
import ko_transfer from "./locales/ko/transfer.json";

import es_collections from "./locales/es/collections.json";
import es_editor from "./locales/es/editor.json";
import es_tools from "./locales/es/tools.json";
import es_transfer from "./locales/es/transfer.json";

export type Dictionary = Record<string, string>;
export const DICTIONARIES: Record<Language, Dictionary> = {
  "en": { ...en_account, ...en_calendar, ...en_collections, ...en_common, ...en_dictionary, ...en_editor, ...en_home, ...en_navigation, ...en_preferences, ...en_quicknotes, ...en_study, ...en_tools, ...en_transfer },
  "zh-TW": { ...zhTW_account, ...zhTW_calendar, ...zhTW_collections, ...zhTW_common, ...zhTW_dictionary, ...zhTW_editor, ...zhTW_home, ...zhTW_navigation, ...zhTW_preferences, ...zhTW_quicknotes, ...zhTW_study, ...zhTW_tools, ...zhTW_transfer },
  "ja": { ...ja_dictionary, ...ja_collections, ...ja_editor, ...ja_tools, ...ja_transfer, ...ja_account, ...ja_calendar, ...ja_common, ...ja_home, ...ja_navigation, ...ja_preferences, ...ja_quicknotes, ...ja_study },
  "ko": { ...ko_collections, ...ko_editor, ...ko_tools, ...ko_transfer, ...ko_account, ...ko_calendar, ...ko_common, ...ko_home, ...ko_navigation, ...ko_preferences, ...ko_quicknotes, ...ko_study },
  "es": { ...es_collections, ...es_editor, ...es_tools, ...es_transfer, ...es_account, ...es_calendar, ...es_common, ...es_home, ...es_navigation, ...es_preferences, ...es_quicknotes, ...es_study },
};
