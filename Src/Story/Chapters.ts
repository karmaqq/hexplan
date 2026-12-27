import { game, quarantine, type ItemId } from '../Core/World';

export type Stage = { title: string; hint: string; nudge?: string };
export type CheckItem = { label: string; done: boolean };

export type Chapter = {
  id: string;
  name: string;
  done: () => boolean;
  started?: () => boolean;
  stage: () => Stage;
};

const open = (flag: string) => game.openLocks.includes(flag);
const has = (item: ItemId) => game.slots.includes(item);

export const CHAPTERS: Chapter[] = [
  {
    id: 'wake',
    name: 'Uyanış',
    done: () => game.headsetTaken,
    stage: () => !game.hasUv
      ? { title: 'Feneri al', hint: 'Merkezdeki kaidede bir fener duruyor.' }
      : { title: 'Dinleyen duvar', hint: 'Bu tesiste nasıl yürüdüğün önemli.', nudge: 'Dalgalı zeminde her rengin kendine göre bir adımı var.' },
  },
  {
    id: 'explore',
    name: 'Keşif',
    done: () => game.benchSeen || game.crafted,
    stage: () => ({ title: 'Tesisi dolaş', hint: 'Açık kapıların ardında ne var, bak.' }),
  },
  {
    id: 'parts',
    name: 'Dağınık Parçalar',
    done: () => game.crafted,
    stage: () => ({ title: 'Bir geçiş aracı', hint: 'Malzemeleri topla, tezgâha getir.' }),
  },
  {
    id: 'power',
    name: 'Kesik Hat',
    done: () => open('guc'),
    started: () => game.listenSolved || game.fuseIn || has('fuse'),
    stage: () => {
      if (game.fuseIn) return { title: 'Devreyi kapat', hint: 'Pano hazır, bekliyor.' };
      if (has('fuse')) return { title: 'Eksik halka', hint: 'Bu sigorta karanlık bir panoya ait.', nudge: 'Durdukça ağırlaşan odayı hatırla.' };
      if (!game.listenSolved) return { title: 'Duvarların içindeki ses', hint: 'Gözün göremediğini kulağın bulabilir.', nudge: 'Delikli zeminli odada kulaklığını tak.' };
      return { title: 'Sesin altı', hint: 'Frekanslar sustu. Kaynak hâlâ orada.', nudge: 'Zemine dikkatli bak.' };
    },
  },
  {
    id: 'seal',
    name: 'Karantina',
    done: () => open('muhur'),
    started: () => open('guc'),
    stage: () => {
      if (!open('kasa')) {
        if (quarantine.left <= 0) return { title: 'Kapalı arşiv', hint: 'Güç geldi. Karantina odası uyandı.', nudge: 'Düğmeye basmadan önce köprüdeki şalterin yerini öğren.' };
        return { title: 'Süre işliyor', hint: quarantine.armed ? 'Kasa açık. Koş.' : 'Önce şalter, sonra arşiv.' };
      }
      if (!has('seal')) return { title: 'Arşivin emaneti', hint: 'Sessiz odada bir kaide ışıyor.' };
      return { title: 'Saklı iz', hint: 'Mühür bazı kapıları tanıyor.', nudge: 'Toz arşivinde kıpırdamadan beklersen izi görürsün.' };
    },
  },
  {
    id: 'shore',
    name: 'Karşı Kıyı',
    done: () => open('sal'),
    started: () => game.crafted && open('muhur'),
    stage: () => ({ title: 'Suyun öte yanı', hint: 'Aşağıda bir şeyler aç. Yüzmeyi deneme.', nudge: 'Balıklı havuzun kıyısından salla geçilir.' }),
  },
  {
    id: 'gear',
    name: 'Eksik Diş',
    done: () => open('disli'),
    started: () => open('sal'),
    stage: () => has('gear')
      ? { title: 'Büyük çark', hint: 'Mekanizmanın bir dişi eksik.' }
      : { title: 'Dönmeyen parça', hint: 'Preslerin çalıştığı hatta bir şey unutulmuş.', nudge: 'Güçle açılan kapıların ardını yokla.' },
  },
  {
    id: 'poison',
    name: 'Zehirli Yol',
    done: () => game.visited.includes(32),
    started: () => open('disli'),
    stage: () => !game.hasBoots
      ? { title: 'Bir kilit tıkladı', hint: 'Çark dönünce başka bir yer de güç aldı.', nudge: 'Ekip dolabına bir bak.' }
      : { title: 'Nefesini tut', hint: 'Seradan yürüyerek çıkılmaz.' },
  },
  {
    id: 'end',
    name: 'Sessizlik',
    done: () => false,
    stage: () => ({ title: 'Yol burada bitiyor', hint: 'Tesisin geri kalanı henüz uyuyor.' }),
  },
];

export function currentChapter(): Chapter {
  const pending = CHAPTERS.filter((c) => !c.done());
  return [...pending].reverse().find((c) => c.started?.()) ?? pending[0];
}

export function materialList(): CheckItem[] | null {
  if (game.crafted || !game.benchSeen) return null;
  const parts = [['wood', 'Odun'], ['rope', 'Halat'], ['nails', 'Çivi']] as const;
  return parts.map(([item, label]) => ({
    label,
    done: !!game.counts[item] || has(item) || game.chest.includes(item),
  }));
}
