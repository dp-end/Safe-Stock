# Safe Stock

**Canlı rezerv kanıtı.** Kripto borsasının kasasında, kullanıcılarına borçlu olduğu kadar para olup olmadığını Monad üzerinde her blokta kontrol eden ve eksik çıktığı anda alarm veren canlı denetim sistemi. Monad Blitz'te geliştirildi.

**Canlı panel:** https://canli-rezerv-kaniti.vercel.app · **Telefondan kontrol ("Param içeride mi?"):** https://canli-rezerv-kaniti.vercel.app/kontrol

![Panel: sağlam](docs/screenshots/1-saglam.png)

## Problem

- **Thodex (Nisan 2021):** Türkiye'deki bir kripto borsasının kurucusu yurt dışına çıktı, kullanıcılar paralarına ulaşamadı. İddianamede 2.027 müşteki ve 356 milyon TL zarar yer alıyor ([NTV](https://www.ntv.com.tr/turkiye/thodex-sorusturmasinda-588-magdur-sikayetci-oldu12-milyon-500-bin-lirama-el-konuldu,eCmj2Z8lq0ibIC8nrmynYQ)).
- **FTX (Kasım 2022):** Müşteri parası gizlice kullanıldı ve borsa bir hafta içinde çöktü.
- **Bugünkü rezerv kanıtları** genellikle ayda bir yayınlanan bir anlık fotoğraf. İki rapor arasında ne olduğu bilinmiyor, rapor günü ödünç parayla kasa doldurulabiliyor ve raporu borsa kendisi hakkında kendisi yayınlıyor.

## Nasıl çalışır

1. **Rezerv, kontrat tarafından okunur.** Borsa rezerv cüzdanlarını bir kez kaydeder. `ReserveMonitor` bu cüzdanların token bakiyelerini kendisi okur (`balanceOf`). Bu rakam için borsaya güvenmek gerekmez.
2. **Borç, Merkle toplam ağacıyla zincire yazılır.** Borsa yaklaşık 6 saniyede bir, tüm kullanıcı bakiyelerinden kurulan Merkle toplam ağacının kökünü ve toplamını gönderir (`commitLiabilities`). Her düğüm iki çocuğun toplamını ayrı ayrı hash'ler:
   `yaprak = keccak256(0x00, kullanıcıHash, bakiye)`, `düğüm = keccak256(0x01, solHash, solToplam, sağHash, sağToplam)`.
   Kullanıcı kimlikleri gizli bir tuzla hash'lendiği için zincirde hiçbir bakiye bir kişiyle eşleştirilemez.
3. **Her blokta bir durum vardır.** `status()` / `snapshot()` üç durumdan birini döndürür: **sağlam** (rezerv ≥ borç), **alarm** (rezerv < borç) ya da **sessiz** (borsa 50 bloktur, yaklaşık 15 saniyedir rapor göndermiyor). `poke()` alarmı zincire `Alarm` olayı olarak yazar.
4. **"Param içeride mi?"** Kullanıcı sadece kendi hesabının 10 adımlı kanıtını alır ve `verifyInclusion` ile doğrudan telefonundan doğrular. Cüzdan ve gas gerekmez. Telefon iki soruya cevap verir:
   - Bakiyem borsanın borç listesinde mi?
   - Kasada bu borçların karşılığı var mı?

   Yanlış bakiye, yanlış toplam ya da listede olmayan bir kullanıcı kanıtın başarısız olmasına yol açar. `dispute()` herkese açık bir itiraz kaydı bırakır.

```mermaid
flowchart LR
  sim["Borsa simülatörü<br/>(dizüstü, 20 blokta bir)"] -- commitLiabilities --> RM
  subgraph Monad testnet
    RM["ReserveMonitor<br/>kök, toplam, durum"] -- balanceOf --> T["MockUSDC<br/>soğuk 800k + sıcak 200k"]
  end
  web["Panel / ve telefon sayfası /kontrol<br/>(tarayıcı, sadece okur)"] -- "snapshot(), verifyInclusion()" --> RM
  web -- operatör butonları --> api["Vercel API route'ları<br/>(anahtarlar sunucuda)"]
  api -- "transfer (kaçış / sıfırla)" --> T
  api -- "poke()" --> RM
  web -- "GET /api/kanit (tek kanıt)" --> api
```

## Neden Monad

- **Hız:** Monad testnet'te ölçtük: 3.000 blok 905 saniyede geldi, yani blok başına yaklaşık **0,3 saniye**. Kasadaki eksik bir sonraki blokta görünür.
- **Maliyet:** Bir borç commit'i yaklaşık 86 bin gas, yani kabaca 0,009 MON. Borsa birkaç saniyede bir rapor gönderebilir. 12 saniyelik bloklar ve Ethereum gas fiyatlarıyla bu pratik değil; bu yüzden orada raporlar ayda bir yayınlanıyor.
- **Birleştirilebilirlik:** Durum zincirde duruyor. Başka bir kontrat `status()`'u okuyup para çekimini ya da kredi vermeyi kendiliğinden durdurabilir.

## Kimin için, bugünden sonra

- **Kullanıcılar:** Borsadaki paralarının gerçekten kasada olduğunu kendileri, telefonlarından ve borsaya güvenmeden kontrol eder.
- **Borsalar:** "Kasamız her blokta herkese açık" demek, güveni bir rekabet avantajına çevirir.
- **Denetleyiciler:** Aylık rapor yerine sürekli ve zincirde kayıtlı bir veri akışı izler.

Sonraki adımlar:
- Rezerv cüzdanlarının kendi kendini kaydetmesi (`msg.sender` ile sahiplik kanıtı)
- Borsanın imzaladığı bakiye makbuzlarıyla kanıtlanabilir itirazlar
- Alarmda kendini durduran bir "Guard" kontratı
- Gerçek bir borsa veritabanıyla entegrasyon

## Kontratlar (Monad testnet, chain 10143)

| Kontrat | Adres |
| --- | --- |
| ReserveMonitor | [`0xEBe5867008021DbE1F16dBbe88F683B48cA47AF6`](https://testnet.monadvision.com/address/0xEBe5867008021DbE1F16dBbe88F683B48cA47AF6) |
| MockUSDC (tUSDC) | [`0xB89Ef791408Af1106851173Ba18197b0C8eAD7B1`](https://testnet.monadvision.com/address/0xB89Ef791408Af1106851173Ba18197b0C8eAD7B1) |

İki kontrat da Sourcify'da doğrulandı (tam eşleşme).

- Rezerv cüzdanları: soğuk `0x837aCC27BC2c4DfD0356876169D3291F966a89F2` (800.000 tUSDC) ve sıcak `0x9C7BA9c2c1dA02A271906e94F556B3A97852364b` (200.000 tUSDC)
- Borsa (borç commit edebilen tek adres): `0x800531EA989905bEE01C6B0a8E36a58Dd611816A`
- Sessizlik eşiği: 50 blok (blok başına ~0,3 sn ile yaklaşık 15 saniye)

## Etkinlikte ne yapıldı

- Repo 5 Aralık 2026'da 13:57'de açıldı. İlk commit 14:13'te atıldı, kontratlar 14:30'da testnet'e deploy edildi. Tüm iş commit geçmişinde adım adım görülebilir.
- **Önceden yapılan iş:** Fikir ve tasarım planı (problem, mimari, gün planı) etkinlikten önce yazıldı. Kodun tamamı etkinlik sırasında yazıldı.
- **Kullanılan hazır parçalar:** Monad'ın Foundry şablonu (`monad-developers/foundry-monad`), OpenZeppelin ERC-20, `create-next-app`, viem ve qrcode.react.

## Klasör yapısı

```
contracts/   Foundry: ReserveMonitor.sol, MockUSDC.sol, 20 test, deploy script'i
web/         Next.js uygulaması (Vercel'de yayında)
  app/              panel (/), telefon sayfası (/kontrol), API route'ları (kacis, sifirla, kanit)
  lib/tree.ts       Merkle toplam ağacı; kontratla bayt bayt aynı hash kuralları
  scripts/          gen-users, check-tree, exchange (borsa simülatörü)
  data/users.json   1.000 demo kullanıcı, toplam 950.000 tUSDC
```

## Kurulum ve çalıştırma

Gerekenler: Foundry, Node 20+, pnpm.

```bash
# kontratlar
cd contracts
forge test                 # 20 test; TypeScript ve Solidity'nin aynı kökü verdiği "altın örnek" dahil
cp .env.example .env       # anahtarları ve adresleri doldur, sonra:
forge script script/Deploy.s.sol --rpc-url monad_testnet --broadcast

# web
cd web
pnpm install
cp .env.example .env.local # kontrat adresleri, sunucu anahtarları, OPERATOR_SECRET
pnpm check-tree            # TS ağacı = Solidity altın kökü; 1.000/1.000 kanıt doğrulanıyor
pnpm exchange              # borsa simülatörü; Ctrl+C = borsa susar
pnpm dev                   # http://localhost:3000 (operatör butonları: /?op=<OPERATOR_SECRET>)
```

## Demo

1. Simülatörü başlat (`pnpm exchange`). Panel yeşil, **%105,26**.
2. İzleyiciler QR'ı okutur ve `/kontrol` sayfasında rastgele bir hesabı zincirde doğrular.
3. Operatör bir miktar yazar ve **Kurucu kaçıyor**'a basar; o kadar tUSDC soğuk cüzdandan çıkar.
   - 50.000 tUSDC'ye kadar kasa borcu hâlâ karşılar ve panel yeşil kalır (30.000 → %102,10).
   - Daha fazlasında ekran kırmızıya döner ve `Alarm` olayı zincire yazılır (200.000 → **%84,21**, "Kasada 150.000 tUSDC eksik").
4. Simülatörü durdur. Yaklaşık 15 saniye sonra panel turuncu olur: "sessiz".
5. **Sıfırla**, kaçış cüzdanındaki her şeyi bir sonraki prova için kasaya geri getirir.

| Alarm | Sessiz borsa | Telefonda kontrol |
| --- | --- | --- |
| ![Alarm](docs/screenshots/2-alarm.png) | ![Sessiz](docs/screenshots/4-sessiz.png) | ![Telefonda kontrol](docs/screenshots/3-telefon-dogrulama.png) |

## Sınırlamalar

- **Demo verisi:** `data/users.json` üretilmiş bir veri ve bu repoda herkese açık. Gerçek bir borsada bu, borsanın gizli kullanıcı veritabanı olur ve her kullanıcı sadece kendi kanıtını alır.
- **Cüzdan sahipliği:** Rezerv cüzdanlarını şu an borsa seçiyor. Başka bir borsanın cüzdanını kendi rezervi gibi göstermeyi engellemek sonraki adım.
- **İtiraz bir sinyal, kanıt değil.** Borsanın imzaladığı bakiye makbuzları, listede olmayan bir kullanıcıyı kanıtlanabilir hale getirir.
- **Sadece kripto:** Bankadaki TL rezervleri zincirde olmadığı için bu yöntemle kanıtlanamaz.
- **Simülatör dizüstünde çalışıyor.** Kapalıyken canlı panel "sessiz" gösterir; bu, sistemin tasarlandığı gibi çalıştığı anlamına gelir.
- Sadece testnet ve sahte (mock) bir stablecoin kullanılıyor.
