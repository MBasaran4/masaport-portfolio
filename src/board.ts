export type Tile = {id:number; kind:string; tr:string; world:string; price:number; rent:number; group:number};
export const BOARD: readonly Tile[] = [
  {
    "id": 0,
    "kind": "start",
    "tr": "Başlangıç Meydanı",
    "world": "Başlangıç Meydanı",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 1,
    "kind": "property",
    "tr": "Balıkesir",
    "world": "Singapur",
    "price": 70,
    "rent": 6,
    "group": 1
  },
  {
    "id": 2,
    "kind": "event",
    "tr": "Şehir gündemi",
    "world": "Şehir gündemi",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 3,
    "kind": "property",
    "tr": "Çanakkale",
    "world": "Sydney",
    "price": 90,
    "rent": 8,
    "group": 1
  },
  {
    "id": 4,
    "kind": "tax",
    "tr": "Belediye vergisi",
    "world": "Belediye vergisi",
    "price": 0,
    "rent": 100,
    "group": 0
  },
  {
    "id": 5,
    "kind": "transport",
    "tr": "Marmara Raylı Hat",
    "world": "Atlantik Terminali",
    "price": 200,
    "rent": 0,
    "group": 0
  },
  {
    "id": 6,
    "kind": "property",
    "tr": "Edirne",
    "world": "Prag",
    "price": 110,
    "rent": 10,
    "group": 2
  },
  {
    "id": 7,
    "kind": "event",
    "tr": "Şehir gündemi",
    "world": "Şehir gündemi",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 8,
    "kind": "property",
    "tr": "Kırklareli",
    "world": "Budapeşte",
    "price": 120,
    "rent": 12,
    "group": 2
  },
  {
    "id": 9,
    "kind": "property",
    "tr": "Tekirdağ",
    "world": "Viyana",
    "price": 130,
    "rent": 14,
    "group": 2
  },
  {
    "id": 10,
    "kind": "special",
    "tr": "Gözaltı / ziyaret",
    "world": "Gözaltı / ziyaret",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 11,
    "kind": "property",
    "tr": "Trabzon",
    "world": "Lizbon",
    "price": 150,
    "rent": 16,
    "group": 3
  },
  {
    "id": 12,
    "kind": "utility",
    "tr": "Enerji ağı",
    "world": "Enerji ağı",
    "price": 150,
    "rent": 0,
    "group": 0
  },
  {
    "id": 13,
    "kind": "property",
    "tr": "Samsun",
    "world": "Porto",
    "price": 160,
    "rent": 18,
    "group": 3
  },
  {
    "id": 14,
    "kind": "property",
    "tr": "Karabük",
    "world": "Valensiya",
    "price": 170,
    "rent": 20,
    "group": 3
  },
  {
    "id": 15,
    "kind": "transport",
    "tr": "Ege Limanı",
    "world": "Pasifik Limanı",
    "price": 200,
    "rent": 0,
    "group": 0
  },
  {
    "id": 16,
    "kind": "property",
    "tr": "Çankırı",
    "world": "Amsterdam",
    "price": 190,
    "rent": 22,
    "group": 4
  },
  {
    "id": 17,
    "kind": "event",
    "tr": "Şehir gündemi",
    "world": "Şehir gündemi",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 18,
    "kind": "property",
    "tr": "Sivas",
    "world": "Berlin",
    "price": 200,
    "rent": 24,
    "group": 4
  },
  {
    "id": 19,
    "kind": "property",
    "tr": "Kayseri",
    "world": "Varşova",
    "price": 210,
    "rent": 26,
    "group": 4
  },
  {
    "id": 20,
    "kind": "special",
    "tr": "Serbest meydan",
    "world": "Serbest meydan",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 21,
    "kind": "property",
    "tr": "Gaziantep",
    "world": "Atina",
    "price": 230,
    "rent": 28,
    "group": 5
  },
  {
    "id": 22,
    "kind": "event",
    "tr": "Şehir gündemi",
    "world": "Şehir gündemi",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 23,
    "kind": "property",
    "tr": "Şanlıurfa",
    "world": "Roma",
    "price": 240,
    "rent": 30,
    "group": 5
  },
  {
    "id": 24,
    "kind": "property",
    "tr": "Diyarbakır",
    "world": "Barselona",
    "price": 250,
    "rent": 32,
    "group": 5
  },
  {
    "id": 25,
    "kind": "transport",
    "tr": "Anadolu Havalimanı",
    "world": "Kıtalararası Havalimanı",
    "price": 200,
    "rent": 0,
    "group": 0
  },
  {
    "id": 26,
    "kind": "property",
    "tr": "Antalya",
    "world": "Seul",
    "price": 270,
    "rent": 34,
    "group": 6
  },
  {
    "id": 27,
    "kind": "property",
    "tr": "Mersin",
    "world": "Hong Kong",
    "price": 280,
    "rent": 36,
    "group": 6
  },
  {
    "id": 28,
    "kind": "utility",
    "tr": "Su ağı",
    "world": "Su ağı",
    "price": 150,
    "rent": 0,
    "group": 0
  },
  {
    "id": 29,
    "kind": "property",
    "tr": "Adana",
    "world": "Tokyo",
    "price": 290,
    "rent": 38,
    "group": 6
  },
  {
    "id": 30,
    "kind": "special",
    "tr": "Denetim noktası",
    "world": "Denetim noktası",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 31,
    "kind": "property",
    "tr": "İzmir",
    "world": "Los Angeles",
    "price": 310,
    "rent": 40,
    "group": 7
  },
  {
    "id": 32,
    "kind": "property",
    "tr": "Aydın",
    "world": "Toronto",
    "price": 320,
    "rent": 42,
    "group": 7
  },
  {
    "id": 33,
    "kind": "event",
    "tr": "Şehir gündemi",
    "world": "Şehir gündemi",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 34,
    "kind": "property",
    "tr": "Muğla",
    "world": "New York",
    "price": 330,
    "rent": 44,
    "group": 7
  },
  {
    "id": 35,
    "kind": "transport",
    "tr": "Karadeniz Terminali",
    "world": "Avrasya Terminali",
    "price": 200,
    "rent": 0,
    "group": 0
  },
  {
    "id": 36,
    "kind": "event",
    "tr": "Şehir gündemi",
    "world": "Şehir gündemi",
    "price": 0,
    "rent": 0,
    "group": 0
  },
  {
    "id": 37,
    "kind": "property",
    "tr": "Ankara",
    "world": "Londra",
    "price": 360,
    "rent": 48,
    "group": 8
  },
  {
    "id": 38,
    "kind": "tax",
    "tr": "Lüks tüketim vergisi",
    "world": "Lüks tüketim vergisi",
    "price": 0,
    "rent": 150,
    "group": 0
  },
  {
    "id": 39,
    "kind": "property",
    "tr": "İstanbul",
    "world": "Paris",
    "price": 400,
    "rent": 54,
    "group": 8
  }
];

const turkeySets=['','Güney Marmara','Trakya','Karadeniz','İç Anadolu','Güneydoğu Anadolu','Akdeniz','Ege','Metropol'];
const worldSets=['','Asya–Okyanusya','Orta Avrupa','İberya','Avrupa Ovası','Akdeniz','Doğu Asya','Kuzey Amerika','Batı Avrupa'];
export const WORLD_LAYOUT=2;
type Layout={map:string;worldLayout?:number};
// Saves and room snapshots predating layout 2 keep their original slots.
// Only look up the former city and its artwork. Never move ownership or prices.
const legacyCities:Record<number,number>={"1":13,"3":14,"9":19,"13":21,"14":26,"16":9,"19":32,"21":16,"26":1,"29":3,"32":29,"34":37,"37":39,"39":34};
export function citySlot(s:Layout,id:number){
 return s.map==='world'&&s.worldLayout===undefined?(legacyCities[id]??id):id;
}
export function groupName(source:string|Layout,group:number){
 const map=typeof source==='string'?source:source.map;
 const legacy=typeof source!=='string'&&source.worldLayout===undefined;
 return (map==='tr'?turkeySets[group]:map==='world'&&!legacy?worldSets[group]:null)||'Grup '+group;
}
