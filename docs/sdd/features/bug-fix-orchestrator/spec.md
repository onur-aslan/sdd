# Feature: Çok Kaynaklı Bug-Fix Orkestratörü

## Overview

`@onuraslan/sdd` paketine eklenen `sdd fix-bugs` alt komutu; GitHub, Jira (Cloud ve self-hosted) ve GitLab üzerinden seçilen bug'ları, seçilebilir bir remote base branch'ten alınan tek bir batch branch'inde sırayla çözer. Her bug için kurulu ajan CLI'sı headless olarak çalıştırılır ve `bug-fix` skill'i `--output json` ile çağrılır. Sonuçlar, her bug için birebir `bug-fix` JSON şemasında üretilir.

## Specs

### Dağıtım ve Komut Yüzeyi

**SP-1 — Araç, mevcut `sdd` CLI'sına `fix-bugs` alt komutu olarak eklenir; ayrı paket veya binary oluşturulmaz.**

**SP-2 — Paket runtime bağımlılıksız kalır; sağlayıcı erişimi Node native `fetch` ile yapılır.**

**SP-3 — Komut yüzeyi `sdd fix-bugs [seçenekler]` biçimindedir; `sdd --help` çıktısına eklenir.**

### Ajan Çalıştırma

**SP-4 — Her issue için ayrı bir headless ajan süreci spawn edilir; issue'lar arasında ajan bağlamı paylaşılmaz.**

**SP-5 — v1 ajan adapter'ları `claude`, `codex` ve `opencode`'dur. Cursor adapter'ı v1 kapsamı dışındadır.**

**SP-6 — Ajan seçimi, kurulu hedefin `sdd.json` metadata'sından otomatik algılanır; `--agent <claude|codex|opencode>` ile ezilir. Birden fazla hedef kuruluysa ilk desteklenen adapter kullanılır ve kullanıcıya uyarı verilir.**

**SP-7 — Her ajan çağrısı `bug-fix` skill'ini `--output json` ile çalıştırır; ajan stdout'undan tek bir JSON nesnesi ayıklanır.**

**SP-8 — `--max-turns` değeri `bug-fix` skill'ine olduğu gibi iletilir; varsayılan `10`'dur.**

**SP-9 — Her issue için `--timeout` uygulanır; varsayılan `2h`'dir. Süre aşılırsa süreç sonlandırılır ve sonuç `blocked` olarak raporlanır.**

### Kaynak Entegrasyonları

**SP-10 — GitHub, Jira ve GitLab için ayrı adapter'lar bulunur; her adapter `list` ve `get` işlemlerini ve ortak normalize çıktıyı sağlar.**

**SP-11 — Kimlik bilgileri yalnızca ortam değişkenlerinden okunur: `GITHUB_TOKEN`, `JIRA_EMAIL` + `JIRA_TOKEN`, `GITLAB_TOKEN`. Token değerleri hiçbir dosyaya yazılmaz.**

**SP-12 — Jira adapter'ı hem Cloud hem self-hosted kurulumları destekler: `baseUrl`, `auth: basic|bearer` ve `apiVersion: 2|3` ayrı ayrı yapılandırılır.**

**SP-13 — GitHub ve GitLab `baseUrl` ile self-hosted örneklere yönlendirilebilir; varsayılanlar `https://github.com` ve `https://gitlab.com`'dur.**

**SP-14 — Sorgulama biçimleri: GitHub `repo` + `label`/`state`, GitLab `project` + `label`/`state`, Jira `jql`.**

**SP-15 — HTTP 429/403 yanıtlarında `Retry-After` süresi kadar beklenir ve istek yeniden denenir. 5xx ve ağ hatalarında en fazla 2 deneme yapılır; başarısız olursa issue `blocked` işaretlenir ve batch devam eder.**

**SP-16 — Normalize edilmiş issue modeli: `id`, `title`, `body`, `labels`, `comments`, `url` ve `source`.**

### Kurulum ve Yapılandırma

**SP-17 — İlk çalıştırmada interaktif sihirbaz kullanıcıyı yönlendirir; elle config dosyası düzenlenmesi gerekmez.**

**SP-18 — Sihirbaz sonucu `.sdd/bugfix.json` dosyasına otomatik yazılır; sonraki çalıştırmalar bu dosyayı sessizce kullanır.**

**SP-19 — `--no-save` bayrağı tek seferlik mod sağlar; hiçbir ayar diske yazılmaz.**

**SP-20 — Yapılandırma önceliği: CLI bayrağı > ortam değişkeni > `.sdd/bugfix.json` > sihirbaz.**

**SP-21 — `.sdd/bugfix.json` yalnızca token'ların ortam değişkeni adlarını saklar; token değerlerini içermez.**

### Issue Seçimi

**SP-22 — Seçim hibrittir: TTY oturumunda çoklu seçim listesi sunulur; TTY olmayan ortamda `--label`, `--jql`, `--issues` ve `--limit` bayrakları kullanılır.**

**SP-23 — `--issues` açık ID listesi alır (ör. `142,139` veya `APP-12,APP-15`); `--limit` seçilecek en fazla issue sayısını belirler.**

**SP-24 — Seçim sırası deterministiktir: sağlayıcının döndürdüğü sıra, ardından issue ID'sine göre artan sıralama.**

### Branch ve Git Yaşam Döngüsü

**SP-25 — Batch başına tek branch kullanılır; tüm düzeltmeler bu branch'e sırayla commit edilir.**

**SP-26 — Base branch varsayılanı `origin/HEAD`'dir; `--base <branch>` ile herhangi bir remote branch (ör. `develop`, `release/2.4`) seçilebilir. `main` zorunlu değildir.**

**SP-27 — Her çalıştırmada `git fetch origin <base>` çalıştırılır ve yeni branch `origin/<base>` üzerinden açılır.**

**SP-28 — Branch adı `sdd/bugfix-<YYYYMMDD-HHmm>` biçimindedir; ad çakışırsa `-2`, `-3` soneki eklenir; `--branch` ile tam ad ezilebilir.**

**SP-29 — Çalışma ağacı kirliyse varsayılan davranış durup kullanıcıya stash veya iptal seçeneği sunmaktır. `--stash` otomatik stash/pop uygular; `--no-interactive` kirli ağaçta hata ile çıkar.**

**SP-30 — Commit'ler `bug-fix` skill'i tarafından `fix: <özet>` mesajıyla ve yalnızca `status: fixed` durumunda atılır.**

**SP-31 — Varsayılan olarak push yapılmaz; `--push` verilirse batch sonunda `git push -u origin <branch>` çalıştırılır ve push başarılıysa `fixed` sonuçlu issue'lar sağlayıcıda kapatılır. Push başarısızsa veya kapalıysa issue kapatılmaz.**

**SP-32 — PR/MR açma v1 kapsamı dışındadır.**

### Yürütme Semantiği

**SP-33 — Issue'lar sıralı (sequential) işlenir; eşzamanlı ajan süreci başlatılmaz.**

**SP-34 — Bir issue `fixed` dışında sonuçlanırsa batch devam eder; `--fail-fast` verilirse ilk başarısızlıkta durulur.**

**SP-35 — `--resume <run-dir>` verildiğinde `summary.json` okunur, tamamlanmış issue'lar atlanır ve aynı run dizinine devam edilir.**

**SP-36 — `--dry-run` seçilen issue'ları, açılacak branch adını ve prompt dosya yollarını gösterir; branch açmaz, ajan çalıştırmaz, commit atmaz.**

### Çıktı

**SP-37 — Her issue için `.sdd/bugfix-runs/<YYYYMMDD-HHmm>/<issue>.json` yazılır ve içerik `bug-fix` skill'inin JSON şemasına birebir uyar.**

**SP-38 — Aynı run dizininde `summary.json` bulunur; `runs` (issue, status, dosya) ve `counts` (durum başına adet) alanlarını içerir.**

**SP-39 — Her issue için ajana verilen prompt `<issue>.prompt.md` olarak run dizininde saklanır.**

**SP-40 — Varsayılan çıktı insan okunur özettir. `--output json` verildiğinde stdout'a NDJSON yazılır; her satır bir `bug-fix` JSON nesnesidir.**

**SP-41 — Çıkış kodları: `0` tüm seçilenler `fixed`; `1` en az bir issue `fixed` değil; `2` preflight hatası (kimlik doğrulama, kirli ağaç, base branch yok, ajan yok).**

### Bağlam ve Limitler

**SP-42 — Ajana verilen bağlam başlık, gövde, etiketler, yorumlar ve issue URL'sini içerir; yorum metni çok büyükse toplam bağlam ~50.000 karakterle sınırlanır.**

**SP-43 — Token maliyeti bir kısıt değildir; bağlam kalite lehine geniş tutulur.**

**SP-44 — Korunan kontroller issue timeout'u, rate-limit backoff'u ve sınırlı yeniden denemedir.**

### Güvenlik ve Sınırlar

**SP-45 — Token, kimlik bilgisi ve tam log dökümleri; konsol çıktısına, JSON sonuçlarına ve prompt dosyalarına yazılmaz.**

**SP-46 — `--dry-run` ve `--no-interactive` bayrakları CI kullanımı için desteklenir.**

**SP-47 — Cursor adapter'ı ve otomatik PR/MR açma v2 takip işleridir.**

### Zamanlanmış Çalıştırmalar

**SP-48 — UI'dan oluşturulan zamanlanmış çalıştırmalar (tek seferlik veya günlük) yalnızca `sdd-bug` etiketli issue'ları işler; açık ID seçimi ve diğer etiket filtreleri yok sayılır. Jira'da `sdd-bug` koşulu mevcut JQL'e `AND` ile eklenir.**

**SP-49 — Zamanlanmış çalıştırmalar batch branch'ini her zaman push eder ve `fixed` sonuçlu issue'ları kapatır. Kapatma hatası batch'i başarısız yapmaz; uyarı olarak raporlanır.**

**SP-50 — Base branch UI'da uzak branch önerileriyle seçilebilir; her çalıştırma `origin/<base>` üzerinden yeni bir `sdd/bugfix-<YYYYMMDD-HHmm>` branch'i açar.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | Bir geliştirici olarak, GitHub/Jira/GitLab'dan seçtiğim bug'ların tek bir branch'te sırayla çözülmesini istiyorum; böylece bağlam değiştirmeden bir batch'i kapatabilirim. | - AC-01.1 İlk çalıştırmada sihirbaz kaynak, base URL, auth ve token env değerlerini sorar ve `.sdd/bugfix.json` üretir.<br>- AC-01.2 TTY'de çoklu seçim, non-TTY'de `--label/--jql/--issues/--limit` çalışır.<br>- AC-01.3 Branch, `--base` ile seçilen remote base'ten `fetch` sonrası açılır.<br>- AC-01.4 Issue'lar sıralı işlenir; aynı anda tek ajan süreci çalışır.<br>- AC-01.5 Bir issue başarısız olursa batch devam eder; `--fail-fast` ile durur. | Must have |
| US-02 | Bir CI mühendisi olarak, her bug'ın sonucunu `bug-fix` JSON şemasında almak istiyorum; böylece sonuçları ayrıştırıp raporlayabilirim. | - AC-02.1 Her issue için yazılan `<issue>.json` `bug-fix` şemasına birebir uyar.<br>- AC-02.2 `summary.json` issue, status ve dosya eşlemesini içerir.<br>- AC-02.3 `--output json` stdout'a NDJSON yazar.<br>- AC-02.4 Exit code `0/1/2` olarak ayrışır. | Must have |
| US-03 | Bir geliştirici olarak, kesilen batch'e kaldığı yerden devam etmek ve çalıştırmadan önce seçimi görmek istiyorum. | - AC-03.1 `--resume <run-dir>` tamamlanmış issue'ları atlar.<br>- AC-03.2 `--dry-run` branch açmaz, ajan çalıştırmaz, commit atmaz.<br>- AC-03.3 Kirli ağaçta stash/iptal seçeneği sunulur; `--stash` otomatik uygular. | Should have |
| US-04 | Güvenlik bilinci olan bir kullanıcı olarak, token'ların yalnızca ortam değişkenlerinden okunmasını istiyorum; böylece secret'lar diske sızmaz. | - AC-04.1 Token değerleri `.sdd/bugfix.json` içine yazılmaz, yalnızca env adı saklanır.<br>- AC-04.2 Token'lar konsol, JSON ve prompt dosyalarında görünmez. | Must have |
| US-05 | Claude Code, Codex veya OpenCode kullanıcısı olarak, aracın kurulu ajanımı algılamasını ve gerekirse değiştirebilmemizi istiyorum. | - AC-05.1 Ajan, `sdd.json` üzerinden otomatik algılanır.<br>- AC-05.2 `--agent` algılamayı ezer.<br>- AC-05.3 Cursor v1'de desteklenmez ve net hata verir. | Must have |
| US-06 | Bir geliştirici olarak, Jira'nın hem Cloud hem self-hosted kurulumunda çalışmasını istiyorum. | - AC-06.1 `baseUrl`, `auth: basic|bearer` ve `apiVersion: 2|3` birlikte yapılandırılabilir.<br>- AC-06.2 `jql` ile issue listesi çekilir ve normalize edilir. | Must have |

## Visual Mock

```
$ sdd fix-bugs --source github --repo acme/app
? Base branch [origin/develop]:
? Açık bug'lar (boşlukla işaretle):
  [x] #142  Checkout toplamı yanlış
  [ ] #141  Login sonrası 500
  [x] #139  CSV indirme bozuk

→ git fetch origin develop
→ git switch -c sdd/bugfix-20261128-1430 origin/develop

[1/2] #142  Checkout toplamı yanlış
      agent: claude (auto)
      → {"skill":"bug-fix","status":"fixed",...}
      ✓ fix: #142 checkout toplamını kupon sonrası yeniden hesapla

[2/2] #139  CSV indirme bozuk
      → {"skill":"bug-fix","status":"not_reproduced",...}
      ⚠ commit yok, devam ediliyor

Özet: 1 fixed, 1 not_reproduced
Çıktı: .sdd/bugfix-runs/20261128-1430/
Sonraki adım: git push -u origin sdd/bugfix-20261128-1430
```
