'use strict';
// Microsoft Store listing texts, one entry per language (Partner Center -> Store listings).
// Fields: title, short (short description), desc (description), features (up to 20, 200 chars each),
// keywords (up to 7), notes (release notes).
module.exports = {
  he: {
    title: 'גיבוי משלים',
    short: 'מגבה לדיסק החיצוני רק את מה שחסר או השתנה. בלי למחוק כלום, בלי להעתיק הכול מחדש.',
    desc: `גיבוי משלים סורק את התיקייה שבמחשב ואת הדיסק החיצוני, משווה ביניהם ומעתיק רק את מה שחסר בדיסק או השתנה מאז הגיבוי הקודם.

במקום להעתיק שוב ושוב הכול, אתה רואה בדיוק מה חסר, מה שונה ומה כבר מגובה, ומחליט מה לגבות.

• סריקה והשוואה: רשימה ברורה של קבצים חסרים, שונים וזהים.
• בטוח: האפליקציה אף פעם לא מוחקת קבצים מהדיסק. כשקובץ מוחלף, הגרסה הקודמת נשמרת.
• חכם: מזהה קובץ שכבר קיים בדיסק בתיקייה אחרת או בשם אחר, ולא מעתיק אותו שוב.
• קבצים ותיקיות כפולים: מאתר קבצים זהים בתוכן (לפי גודל, תאריך וטביעת אצבע) ומראה כמה מקום הם תופסים.
• בחירה: מסמנים אילו תיקיות לגבות, והבחירה נשמרת לפעם הבאה.
• יומן גיבוי: מה הועתק ומתי, ישירות בדיסק.
• מהיר: מעתיק כמה קבצים במקביל.
• פרטי: הכול נעשה במחשב שלך. שום קובץ לא נשלח לאינטרנט.

14 ימי ניסיון של הגרסה המלאה. אחר כך הגרסה החינמית מגבה רק קבצים שחסרים בדיסק, עד 1,000 קבצים או 10 GB בכל גיבוי, ולא מחליפה קבצים שהשתנו. הגרסה המלאה נפתחת בתשלום חד-פעמי, בלי מנוי.`,
    features: ['מעתיק רק קבצים חסרים או שהשתנו', 'לא מוחק אף פעם קבצים מהדיסק', 'שומר את הגרסה הקודמת כשקובץ מוחלף', 'מזהה קבצים שהועברו או ששמם שונה', 'מאתר קבצים ותיקיות כפולים', 'זוכר אילו תיקיות לא לגבות', 'יומן גיבוי בדיסק', 'עובד במחשב בלבד, בלי אינטרנט'],
    keywords: ['גיבוי', 'דיסק חיצוני', 'העתקת קבצים', 'סנכרון', 'השוואת תיקיות', 'קבצים כפולים', 'כונן גיבוי'],
    notes: 'גרסה ראשונה בחנות.',
  },
  en: {
    title: 'TopUp Backup',
    short: 'Backs up to your external drive only what is missing or changed. Nothing deleted, nothing copied twice.',
    desc: `TopUp Backup scans a folder on your computer and your external drive, compares them, and copies only what is missing on the drive or has changed since the last backup.

Instead of copying everything again and again, you see exactly what is missing, what changed and what is already backed up, and you decide what to back up.

• Scan and compare: a clear list of missing, changed and identical files.
• Safe: the app never deletes files from the drive. When a file is replaced, the previous version is kept.
• Smart: recognizes a file that is already on the drive in another folder or under another name, and does not copy it again.
• Duplicate files and folders: finds files with identical content (by size, date and fingerprint) and shows how much space they take.
• Your choice: check which folders to back up, and the choice is saved for next time.
• Backup log: what was copied and when, right on the drive.
• Fast: copies several files at once.
• Private: everything happens on your computer. No file is ever sent to the internet.

14-day trial of the full version. After that, the free version backs up only files that are missing on the drive, up to 1,000 files or 10 GB per backup, and does not update changed files. The full version unlocks with a one-time payment, no subscription.`,
    features: ['Copies only missing or changed files', 'Never deletes files from the drive', 'Keeps the previous version when a file is replaced', 'Recognizes moved or renamed files', 'Finds duplicate files and folders', 'Remembers which folders to skip', 'Backup log on the drive', 'Works offline, on your computer only'],
    keywords: ['backup', 'external drive', 'file copy', 'sync', 'folder compare', 'duplicate files', 'incremental backup'],
    notes: 'First Store release.',
  },
  es: {
    title: 'TopUp Backup',
    short: 'Copia en tu disco externo solo lo que falta o cambió. Sin borrar nada, sin copiar todo otra vez.',
    desc: `TopUp Backup examina una carpeta de tu equipo y tu disco externo, los compara y copia solo lo que falta en el disco o cambió desde la última copia.

En lugar de copiar todo una y otra vez, ves exactamente qué falta, qué cambió y qué ya está respaldado, y tú decides qué copiar.

• Examinar y comparar: una lista clara de archivos que faltan, cambiados e idénticos.
• Seguro: la aplicación nunca borra archivos del disco. Cuando un archivo se reemplaza, se conserva la versión anterior.
• Inteligente: reconoce un archivo que ya está en el disco en otra carpeta o con otro nombre, y no lo vuelve a copiar.
• Archivos y carpetas duplicados: encuentra archivos con contenido idéntico (por tamaño, fecha y huella) y muestra cuánto espacio ocupan.
• Tú eliges: marca qué carpetas respaldar, y la selección se guarda para la próxima vez.
• Registro de copias: qué se copió y cuándo, directamente en el disco.
• Rápido: copia varios archivos a la vez.
• Privado: todo ocurre en tu equipo. Ningún archivo se envía a internet.

Prueba de 14 días de la versión completa. Después, la versión gratuita respalda solo los archivos que faltan en el disco, hasta 1.000 archivos o 10 GB por copia, y no actualiza los archivos modificados. La versión completa se desbloquea con un pago único, sin suscripción.`,
    features: ['Copia solo archivos que faltan o cambiaron', 'Nunca borra archivos del disco', 'Conserva la versión anterior al reemplazar', 'Reconoce archivos movidos o renombrados', 'Encuentra archivos y carpetas duplicados', 'Recuerda qué carpetas omitir', 'Registro de copias en el disco', 'Funciona sin conexión, solo en tu equipo'],
    keywords: ['copia de seguridad', 'disco externo', 'copiar archivos', 'sincronizar', 'comparar carpetas', 'archivos duplicados', 'respaldo'],
    notes: 'Primera versión en la Store.',
  },
  fr: {
    title: 'TopUp Backup',
    short: `Sauvegarde sur votre disque externe uniquement ce qui manque ou a changé. Rien n'est supprimé.`,
    desc: `TopUp Backup analyse un dossier de votre ordinateur et votre disque externe, les compare et copie uniquement ce qui manque sur le disque ou a changé depuis la dernière sauvegarde.

Au lieu de tout recopier encore et encore, vous voyez exactement ce qui manque, ce qui a changé et ce qui est déjà sauvegardé, et vous décidez quoi sauvegarder.

• Analyser et comparer : une liste claire des fichiers manquants, modifiés et identiques.
• Sûr : l'application ne supprime jamais de fichiers du disque. Quand un fichier est remplacé, la version précédente est conservée.
• Intelligent : reconnaît un fichier déjà présent sur le disque dans un autre dossier ou sous un autre nom, et ne le recopie pas.
• Fichiers et dossiers en double : trouve les fichiers au contenu identique (taille, date et empreinte) et indique l'espace qu'ils occupent.
• À vous de choisir : cochez les dossiers à sauvegarder, le choix est enregistré pour la prochaine fois.
• Journal de sauvegarde : ce qui a été copié et quand, directement sur le disque.
• Rapide : copie plusieurs fichiers à la fois.
• Privé : tout se passe sur votre ordinateur. Aucun fichier n'est envoyé sur internet.

Essai de 14 jours de la version complète. Ensuite, la version gratuite sauvegarde uniquement les fichiers absents du disque, jusqu'à 1 000 fichiers ou 10 Go par sauvegarde, et ne met pas à jour les fichiers modifiés. La version complète se débloque par un paiement unique, sans abonnement.`,
    features: ['Copie uniquement les fichiers manquants ou modifiés', 'Ne supprime jamais de fichiers du disque', 'Conserve la version précédente en cas de remplacement', 'Reconnaît les fichiers déplacés ou renommés', 'Trouve les fichiers et dossiers en double', 'Mémorise les dossiers à ignorer', 'Journal de sauvegarde sur le disque', 'Fonctionne hors ligne, sur votre ordinateur'],
    keywords: ['sauvegarde', 'disque externe', 'copie de fichiers', 'synchronisation', 'comparer dossiers', 'fichiers en double', 'sauvegarde incrémentielle'],
    notes: 'Première version sur le Store.',
  },
  de: {
    title: 'TopUp Backup',
    short: 'Sichert auf Ihren externen Datenträger nur, was fehlt oder sich geändert hat. Nichts wird gelöscht.',
    desc: `TopUp Backup durchsucht einen Ordner auf Ihrem Computer und Ihren externen Datenträger, vergleicht beide und kopiert nur, was auf dem Datenträger fehlt oder sich seit der letzten Sicherung geändert hat.

Statt immer wieder alles zu kopieren, sehen Sie genau, was fehlt, was sich geändert hat und was bereits gesichert ist, und entscheiden selbst, was gesichert wird.

• Durchsuchen und vergleichen: eine klare Liste fehlender, geänderter und identischer Dateien.
• Sicher: Die App löscht niemals Dateien vom Datenträger. Wird eine Datei ersetzt, bleibt die vorherige Version erhalten.
• Intelligent: erkennt eine Datei, die bereits in einem anderen Ordner oder unter anderem Namen auf dem Datenträger liegt, und kopiert sie nicht erneut.
• Doppelte Dateien und Ordner: findet Dateien mit identischem Inhalt (Größe, Datum und Fingerabdruck) und zeigt, wie viel Platz sie belegen.
• Ihre Auswahl: Markieren Sie, welche Ordner gesichert werden. Die Auswahl wird für das nächste Mal gespeichert.
• Sicherungsprotokoll: was wann kopiert wurde, direkt auf dem Datenträger.
• Schnell: kopiert mehrere Dateien gleichzeitig.
• Privat: Alles geschieht auf Ihrem Computer. Keine Datei wird ins Internet gesendet.

14 Tage Testversion der Vollversion. Danach sichert die kostenlose Version nur Dateien, die auf dem Laufwerk fehlen, bis zu 1.000 Dateien oder 10 GB pro Sicherung, und aktualisiert keine geänderten Dateien. Die Vollversion wird mit einer einmaligen Zahlung freigeschaltet, ohne Abo.`,
    features: ['Kopiert nur fehlende oder geänderte Dateien', 'Löscht niemals Dateien vom Datenträger', 'Behält die vorherige Version beim Ersetzen', 'Erkennt verschobene oder umbenannte Dateien', 'Findet doppelte Dateien und Ordner', 'Merkt sich, welche Ordner übersprungen werden', 'Sicherungsprotokoll auf dem Datenträger', 'Funktioniert offline, nur auf Ihrem Computer'],
    keywords: ['Datensicherung', 'externe Festplatte', 'Dateien kopieren', 'Synchronisieren', 'Ordner vergleichen', 'doppelte Dateien', 'inkrementelle Sicherung'],
    notes: 'Erste Version im Store.',
  },
  ru: {
    title: 'TopUp Backup',
    short: 'Копирует на внешний диск только то, чего нет или что изменилось. Ничего не удаляет.',
    desc: `TopUp Backup сканирует папку на компьютере и внешний диск, сравнивает их и копирует только то, чего нет на диске или что изменилось с последнего резервного копирования.

Вместо того чтобы снова и снова копировать всё, вы видите, чего не хватает, что изменилось и что уже сохранено, и сами решаете, что копировать.

• Сканирование и сравнение: понятный список отсутствующих, изменённых и одинаковых файлов.
• Безопасно: приложение никогда не удаляет файлы с диска. При замене файла предыдущая версия сохраняется.
• Умно: распознаёт файл, который уже есть на диске в другой папке или под другим именем, и не копирует его повторно.
• Дубликаты файлов и папок: находит файлы с одинаковым содержимым (по размеру, дате и отпечатку) и показывает, сколько места они занимают.
• Ваш выбор: отметьте папки для копирования, выбор сохранится на следующий раз.
• Журнал копирования: что и когда скопировано, прямо на диске.
• Быстро: копирует несколько файлов одновременно.
• Конфиденциально: всё происходит на вашем компьютере. Ни один файл не отправляется в интернет.

14 дней пробного периода полной версии. Затем бесплатная версия копирует только файлы, которых нет на диске, до 1000 файлов или 10 ГБ за одно копирование, и не обновляет изменённые файлы. Полная версия открывается разовой оплатой, без подписки.`,
    features: ['Копирует только отсутствующие или изменённые файлы', 'Никогда не удаляет файлы с диска', 'Сохраняет предыдущую версию при замене', 'Распознаёт перемещённые и переименованные файлы', 'Находит дубликаты файлов и папок', 'Запоминает, какие папки пропускать', 'Журнал копирования на диске', 'Работает без интернета, только на компьютере'],
    keywords: ['резервное копирование', 'внешний диск', 'копирование файлов', 'синхронизация', 'сравнение папок', 'дубликаты файлов', 'бэкап'],
    notes: 'Первая версия в Store.',
  },
  ar: {
    title: 'TopUp Backup',
    short: 'ينسخ إلى القرص الخارجي فقط ما هو مفقود أو متغيّر. دون حذف أي شيء.',
    desc: `يفحص TopUp Backup مجلدًا على الكمبيوتر والقرص الخارجي، ويقارن بينهما، وينسخ فقط ما هو مفقود على القرص أو ما تغيّر منذ آخر نسخ احتياطي.

بدلًا من نسخ كل شيء مرة بعد مرة، ترى بالضبط ما هو مفقود وما تغيّر وما تم نسخه بالفعل، وتقرر أنت ما تريد نسخه.

• الفحص والمقارنة: قائمة واضحة بالملفات المفقودة والمتغيّرة والمتطابقة.
• آمن: لا يحذف التطبيق أي ملف من القرص أبدًا. عند استبدال ملف يتم الاحتفاظ بالإصدار السابق.
• ذكي: يتعرّف على الملف الموجود بالفعل على القرص في مجلد آخر أو باسم آخر، ولا ينسخه مرة أخرى.
• الملفات والمجلدات المكررة: يعثر على الملفات ذات المحتوى المتطابق (حسب الحجم والتاريخ والبصمة) ويعرض المساحة التي تشغلها.
• اختيارك: حدّد المجلدات التي تريد نسخها، ويتم حفظ الاختيار للمرة القادمة.
• سجل النسخ: ما تم نسخه ومتى، مباشرة على القرص.
• سريع: ينسخ عدة ملفات في الوقت نفسه.
• خاص: كل شيء يتم على الكمبيوتر. لا يُرسل أي ملف إلى الإنترنت.

فترة تجريبية للإصدار الكامل مدتها 14 يومًا. بعدها ينسخ الإصدار المجاني الملفات الناقصة على القرص فقط، حتى 1000 ملف أو 10 GB في كل نسخ احتياطي، ولا يحدّث الملفات التي تغيّرت. يُفتح الإصدار الكامل بدفعة واحدة دون اشتراك.`,
    features: ['ينسخ الملفات المفقودة أو المتغيّرة فقط', 'لا يحذف أي ملف من القرص أبدًا', 'يحتفظ بالإصدار السابق عند الاستبدال', 'يتعرّف على الملفات المنقولة أو المعاد تسميتها', 'يعثر على الملفات والمجلدات المكررة', 'يتذكر المجلدات التي يتم تخطيها', 'سجل النسخ على القرص', 'يعمل دون إنترنت، على الكمبيوتر فقط'],
    keywords: ['نسخ احتياطي', 'قرص خارجي', 'نسخ الملفات', 'مزامنة', 'مقارنة المجلدات', 'ملفات مكررة', 'نسخ تزايدي'],
    notes: 'أول إصدار في المتجر.',
  },
  pt: {
    title: 'TopUp Backup',
    short: 'Copia para o disco externo só o que falta ou mudou. Nada é apagado, nada é copiado duas vezes.',
    desc: `O TopUp Backup verifica uma pasta do seu computador e o seu disco externo, compara os dois e copia apenas o que falta no disco ou mudou desde o último backup.

Em vez de copiar tudo de novo e de novo, você vê exatamente o que falta, o que mudou e o que já tem backup, e decide o que copiar.

• Verificar e comparar: uma lista clara de arquivos ausentes, alterados e idênticos.
• Seguro: o app nunca apaga arquivos do disco. Quando um arquivo é substituído, a versão anterior é mantida.
• Inteligente: reconhece um arquivo que já está no disco em outra pasta ou com outro nome, e não o copia de novo.
• Arquivos e pastas duplicados: encontra arquivos com conteúdo idêntico (por tamanho, data e impressão digital) e mostra quanto espaço ocupam.
• Você escolhe: marque quais pastas copiar, e a escolha fica salva para a próxima vez.
• Registro de backup: o que foi copiado e quando, direto no disco.
• Rápido: copia vários arquivos ao mesmo tempo.
• Privado: tudo acontece no seu computador. Nenhum arquivo é enviado para a internet.

Teste de 14 dias da versão completa. Depois, a versão gratuita faz backup somente dos arquivos que faltam no disco, até 1.000 arquivos ou 10 GB por backup, e não atualiza arquivos alterados. A versão completa é liberada com um pagamento único, sem assinatura.`,
    features: ['Copia só arquivos ausentes ou alterados', 'Nunca apaga arquivos do disco', 'Mantém a versão anterior ao substituir', 'Reconhece arquivos movidos ou renomeados', 'Encontra arquivos e pastas duplicados', 'Lembra quais pastas ignorar', 'Registro de backup no disco', 'Funciona offline, só no seu computador'],
    keywords: ['backup', 'disco externo', 'copiar arquivos', 'sincronizar', 'comparar pastas', 'arquivos duplicados', 'backup incremental'],
    notes: 'Primeira versão na Store.',
  },
  zh: {
    title: 'TopUp Backup',
    short: '只把缺少或已更改的文件备份到外部磁盘。不删除任何内容，不重复复制。',
    desc: `TopUp Backup 扫描电脑上的文件夹和外部磁盘，进行比较，只复制磁盘上缺少的文件或自上次备份以来已更改的文件。

不必一次又一次地复制全部内容，你可以清楚看到缺少什么、更改了什么、哪些已经备份，并自行决定备份哪些内容。

• 扫描并比较：清晰列出缺少、已更改和相同的文件。
• 安全：应用从不删除磁盘上的文件。替换文件时会保留以前的版本。
• 智能：识别已在磁盘其他文件夹中或以其他名称存在的文件，不会再次复制。
• 重复的文件和文件夹：找出内容相同的文件（按大小、日期和指纹），并显示它们占用的空间。
• 由你选择：勾选要备份的文件夹，选择会保存到下次。
• 备份日志：复制了什么、何时复制，直接保存在磁盘上。
• 快速：同时复制多个文件。
• 隐私：一切都在你的电脑上完成。不会将任何文件发送到互联网。

完整版可免费试用 14 天。之后，免费版仅备份硬盘上缺少的文件，每次最多 1,000 个文件或 10 GB，且不更新已更改的文件。完整版一次性付款即可解锁，无需订阅。`,
    features: ['只复制缺少或已更改的文件', '从不删除磁盘上的文件', '替换文件时保留以前的版本', '识别已移动或重命名的文件', '查找重复的文件和文件夹', '记住要跳过的文件夹', '磁盘上的备份日志', '离线工作，只在你的电脑上运行'],
    keywords: ['备份', '外部磁盘', '复制文件', '同步', '比较文件夹', '重复文件', '增量备份'],
    notes: '首次在 Store 发布。',
  },
  ja: {
    title: 'TopUp Backup',
    short: '不足しているファイルや変更されたファイルだけを外付けディスクにバックアップ。何も削除しません。',
    desc: `TopUp Backup はコンピューター上のフォルダーと外付けディスクをスキャンして比較し、ディスクにないファイルや前回のバックアップ以降に変更されたファイルだけをコピーします。

毎回すべてをコピーし直す代わりに、何が不足し、何が変更され、何がバックアップ済みかを正確に確認し、バックアップする内容を自分で決められます。

• スキャンと比較: 不足・変更・同一のファイルをわかりやすく一覧表示。
• 安全: ディスク上のファイルを削除することはありません。ファイルを置き換えるときは以前のバージョンを保存します。
• スマート: 別のフォルダーや別の名前でディスクにすでにあるファイルを認識し、再コピーしません。
• 重複したファイルとフォルダー: 内容が同じファイルを(サイズ、日時、指紋で)見つけ、使用している容量を表示します。
• 自由に選択: バックアップするフォルダーを選ぶと、その選択は次回のために保存されます。
• バックアップ ログ: 何をいつコピーしたかをディスク上に記録します。
• 高速: 複数のファイルを同時にコピーします。
• プライバシー: すべてコンピューター上で行われます。ファイルがインターネットに送信されることはありません。

完全版を 14 日間無料でお試しいただけます。その後、無料版でバックアップできるのはドライブにないファイルのみで、1 回につき最大 1,000 ファイルまたは 10 GB までです。変更されたファイルは更新されません。完全版はサブスクリプションなしの 1 回払いで利用できます。`,
    features: ['不足または変更されたファイルだけをコピー', 'ディスク上のファイルを削除しない', '置き換え時に以前のバージョンを保存', '移動・名前変更されたファイルを認識', '重複したファイルとフォルダーを検出', 'スキップするフォルダーを記憶', 'ディスク上のバックアップ ログ', 'オフラインで動作、コンピューター上のみ'],
    keywords: ['バックアップ', '外付けディスク', 'ファイル コピー', '同期', 'フォルダー比較', '重複ファイル', '差分バックアップ'],
    notes: 'Store での最初のリリースです。',
  },
  it: {
    title: 'TopUp Backup',
    short: 'Copia sul disco esterno solo ciò che manca o è cambiato. Niente viene eliminato.',
    desc: `TopUp Backup analizza una cartella del computer e il disco esterno, li confronta e copia solo ciò che manca sul disco o è cambiato dall'ultimo backup.

Invece di copiare tutto ogni volta, vedi esattamente cosa manca, cosa è cambiato e cosa è già salvato, e decidi tu cosa copiare.

• Analizza e confronta: un elenco chiaro di file mancanti, modificati e identici.
• Sicuro: l'app non elimina mai file dal disco. Quando un file viene sostituito, la versione precedente viene conservata.
• Intelligente: riconosce un file già presente sul disco in un'altra cartella o con un altro nome, e non lo copia di nuovo.
• File e cartelle duplicati: trova i file con contenuto identico (per dimensione, data e impronta) e mostra quanto spazio occupano.
• Scegli tu: seleziona le cartelle da copiare, la scelta viene salvata per la volta successiva.
• Registro dei backup: cosa è stato copiato e quando, direttamente sul disco.
• Veloce: copia più file contemporaneamente.
• Privato: tutto avviene sul tuo computer. Nessun file viene inviato a internet.

Prova di 14 giorni della versione completa. Poi la versione gratuita esegue il backup solo dei file mancanti sul disco, fino a 1.000 file o 10 GB per backup, e non aggiorna i file modificati. La versione completa si sblocca con un pagamento unico, senza abbonamento.`,
    features: ['Copia solo file mancanti o modificati', 'Non elimina mai file dal disco', 'Conserva la versione precedente in caso di sostituzione', 'Riconosce file spostati o rinominati', 'Trova file e cartelle duplicati', 'Ricorda quali cartelle saltare', 'Registro dei backup sul disco', 'Funziona offline, solo sul tuo computer'],
    keywords: ['backup', 'disco esterno', 'copia file', 'sincronizzazione', 'confronto cartelle', 'file duplicati', 'backup incrementale'],
    notes: 'Prima versione nello Store.',
  },
  ko: {
    title: 'TopUp Backup',
    short: '없거나 변경된 파일만 외장 디스크에 백업합니다. 아무것도 삭제하지 않습니다.',
    desc: `TopUp Backup은 컴퓨터의 폴더와 외장 디스크를 검사하고 비교하여, 디스크에 없거나 마지막 백업 이후 변경된 파일만 복사합니다.

매번 모든 파일을 다시 복사하는 대신, 무엇이 없고 무엇이 변경되었으며 무엇이 이미 백업되었는지 정확히 확인하고 백업할 항목을 직접 결정할 수 있습니다.

• 검사 및 비교: 없는 파일, 변경된 파일, 동일한 파일을 명확하게 보여 줍니다.
• 안전: 디스크의 파일을 절대 삭제하지 않습니다. 파일을 바꿀 때는 이전 버전을 보관합니다.
• 스마트: 디스크의 다른 폴더나 다른 이름으로 이미 있는 파일을 인식하여 다시 복사하지 않습니다.
• 중복 파일 및 폴더: 내용이 같은 파일을(크기, 날짜, 지문으로) 찾아 차지하는 공간을 보여 줍니다.
• 선택은 사용자 몫: 백업할 폴더를 선택하면 다음에도 그대로 저장됩니다.
• 백업 로그: 무엇을 언제 복사했는지 디스크에 바로 기록합니다.
• 빠름: 여러 파일을 동시에 복사합니다.
• 개인 정보 보호: 모든 작업은 컴퓨터에서 이루어집니다. 어떤 파일도 인터넷으로 전송되지 않습니다.

정식 버전을 14일 동안 무료로 사용해 볼 수 있습니다. 이후 무료 버전은 드라이브에 없는 파일만 백업당 최대 1,000개 또는 10GB까지 백업하며, 변경된 파일은 업데이트하지 않습니다. 정식 버전은 구독 없이 한 번 결제로 사용할 수 있습니다.`,
    features: ['없거나 변경된 파일만 복사', '디스크의 파일을 절대 삭제하지 않음', '바꿀 때 이전 버전 보관', '이동하거나 이름을 바꾼 파일 인식', '중복 파일 및 폴더 찾기', '건너뛸 폴더 기억', '디스크에 백업 로그 저장', '오프라인으로 컴퓨터에서만 작동'],
    keywords: ['백업', '외장 디스크', '파일 복사', '동기화', '폴더 비교', '중복 파일', '증분 백업'],
    notes: 'Store 첫 출시 버전입니다.',
  },
};
