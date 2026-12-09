'use strict';
// Names the app writes on the backup disk, per interface language.
// All of them are recognized (skipped when comparing, reused when found), so a disk keeps working
// after the language changes: an existing folder or log in any language is used as is.
const DISK_NAMES = {
  he: { versions: '_גרסאות קודמות', log: '_יומן גיבויים.txt' },
  en: { versions: '_Previous versions', log: '_Backup log.txt' },
  es: { versions: '_Versiones anteriores', log: '_Registro de copias.txt' },
  fr: { versions: '_Versions précédentes', log: '_Journal des sauvegardes.txt' },
  de: { versions: '_Vorherige Versionen', log: '_Sicherungsprotokoll.txt' },
  ru: { versions: '_Предыдущие версии', log: '_Журнал резервного копирования.txt' },
  ar: { versions: '_الإصدارات السابقة', log: '_سجل النسخ الاحتياطي.txt' },
  pt: { versions: '_Versões anteriores', log: '_Registro de backups.txt' },
  zh: { versions: '_以前的版本', log: '_备份日志.txt' },
  ja: { versions: '_以前のバージョン', log: '_バックアップ ログ.txt' },
  it: { versions: '_Versioni precedenti', log: '_Registro dei backup.txt' },
  ko: { versions: '_이전 버전', log: '_백업 로그.txt' },
};
const names = (lang) => DISK_NAMES[lang] || DISK_NAMES.en;
module.exports = { DISK_NAMES, names };
