import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SONGS_ID,
  parseHaftenIndex, resolveHaftId,
  haftenForSong, withSongInHaften,
  slugifyHaftId, uniqueHaftId, moveInList,
  toggleInHaft, sameFileList, matchesSongQuery,
  SORT_MODES, compareSongs, isValidSongFilename,
} from '../js/haften.js';

describe('compareSongs', () => {
  const sortera = (låtar, mode) => [...låtar].sort((a, b) => compareSongs(a, b, mode))
    .map(s => s.title);

  it('lämnar häftesordningen orörd', () => {
    const låtar = [
      { title: 'Öland', artist: 'B' },
      { title: 'Amazing Grace', artist: 'A' },
    ];
    assert.deepEqual(sortera(låtar, 'haft'), ['Öland', 'Amazing Grace']);
  });

  it('sorterar på titel', () => {
    const låtar = [
      { title: 'Termos', artist: 'X' },
      { title: 'Bella Ciao', artist: 'Y' },
      { title: 'Amazing Grace', artist: 'Z' },
    ];
    assert.deepEqual(sortera(låtar, 'title'), ['Amazing Grace', 'Bella Ciao', 'Termos']);
  });

  it('sorterar på artist', () => {
    const låtar = [
      { title: 'Ett', artist: 'Ted Gärdestad' },
      { title: 'Två', artist: 'Cornelis Vreeswijk' },
    ];
    assert.deepEqual(sortera(låtar, 'artist'), ['Två', 'Ett']);
  });

  it('sätter å ä ö sist, inte bland a och o', () => {
    const låtar = [
      { title: 'Öland', artist: '' },
      { title: 'Zebra', artist: '' },
      { title: 'Ärlig', artist: '' },
      { title: 'Åka', artist: '' },
      { title: 'Apa', artist: '' },
    ];
    assert.deepEqual(sortera(låtar, 'title'), ['Apa', 'Zebra', 'Åka', 'Ärlig', 'Öland']);
  });

  it('låter artist avgöra när titlarna är lika', () => {
    const låtar = [
      { title: 'Visa', artist: 'Ted Gärdestad' },
      { title: 'Visa', artist: 'Cornelis Vreeswijk' },
    ];
    assert.deepEqual(
      [...låtar].sort((a, b) => compareSongs(a, b, 'title')).map(s => s.artist),
      ['Cornelis Vreeswijk', 'Ted Gärdestad'],
    );
  });

  it('klarar låtar utan titel eller artist', () => {
    const låtar = [{ title: 'Bella Ciao' }, {}, { artist: 'A' }];
    assert.equal(sortera(låtar, 'title').length, 3);
    assert.equal(sortera(låtar, 'artist').length, 3);
  });

  it('ett okänt läge behandlas som häftesordning', () => {
    const låtar = [{ title: 'Ö', artist: '' }, { title: 'A', artist: '' }];
    assert.deepEqual(sortera(låtar, 'nonsens'), ['Ö', 'A']);
  });

  it('SORT_MODES innehåller de tre lägena', () => {
    assert.deepEqual(SORT_MODES, ['haft', 'title', 'artist']);
  });
});

describe('parseHaftenIndex', () => {
  it('behåller giltiga poster', () => {
    const raw = [{ id: 'demestkoren', namn: 'Demestkören' }];
    assert.deepEqual(parseHaftenIndex(raw), [{ id: 'demestkoren', namn: 'Demestkören' }]);
  });

  it('ger tom lista för icke-array', () => {
    assert.deepEqual(parseHaftenIndex(null), []);
    assert.deepEqual(parseHaftenIndex({}), []);
    assert.deepEqual(parseHaftenIndex('x'), []);
  });

  it('ignorerar poster med ogiltigt id', () => {
    const raw = [
      { id: 'Stora Kören', namn: 'Stora kören' },
      { id: 'kammarkören', namn: 'Kammarkören' },
      { namn: 'Utan id' },
      { id: 'ok', namn: 'OK' },
    ];
    assert.deepEqual(parseHaftenIndex(raw), [{ id: 'ok', namn: 'OK' }]);
  });

  it('ignorerar poster med tomt eller saknat namn', () => {
    const raw = [{ id: 'a', namn: '' }, { id: 'b' }, { id: 'c', namn: 'C' }];
    assert.deepEqual(parseHaftenIndex(raw), [{ id: 'c', namn: 'C' }]);
  });

  it('ignorerar det reserverade id:t __alla', () => {
    const raw = [{ id: ALL_SONGS_ID, namn: 'Fusk' }, { id: 'ok', namn: 'OK' }];
    assert.deepEqual(parseHaftenIndex(raw), [{ id: 'ok', namn: 'OK' }]);
  });

  it('kastar bort extra fält', () => {
    const raw = [{ id: 'a', namn: 'A', hemligt: true }];
    assert.deepEqual(parseHaftenIndex(raw), [{ id: 'a', namn: 'A' }]);
  });
});

describe('resolveHaftId', () => {
  const haften = [{ id: 'a', namn: 'A' }, { id: 'b', namn: 'B' }];

  it('låter url-id vinna över sparat id', () => {
    assert.equal(resolveHaftId(haften, 'b', 'a'), 'b');
  });

  it('faller tillbaka på sparat id när url-id är okänt', () => {
    assert.equal(resolveHaftId(haften, 'finns-inte', 'b'), 'b');
  });

  it('faller tillbaka på sparat id när url-id saknas', () => {
    assert.equal(resolveHaftId(haften, null, 'b'), 'b');
  });

  it('faller tillbaka på första häftet när båda är okända', () => {
    assert.equal(resolveHaftId(haften, 'x', 'y'), 'a');
    assert.equal(resolveHaftId(haften, null, null), 'a');
  });

  it('ger null när det inte finns några häften', () => {
    assert.equal(resolveHaftId([], 'a', 'b'), null);
  });

  it('accepterar __alla när det finns i listan', () => {
    const medAlla = [...haften, { id: ALL_SONGS_ID, namn: 'Alla låtar' }];
    assert.equal(resolveHaftId(medAlla, ALL_SONGS_ID, null), ALL_SONGS_ID);
    assert.equal(resolveHaftId(medAlla, null, ALL_SONGS_ID), ALL_SONGS_ID);
  });
});

describe('haftenForSong', () => {
  const lists = { a: ['x.json', 'y.json'], b: ['y.json'], c: [] };

  it('ger häftena som innehåller låten', () => {
    assert.deepEqual(haftenForSong(lists, 'y.json'), ['a', 'b']);
    assert.deepEqual(haftenForSong(lists, 'x.json'), ['a']);
  });

  it('ger tom lista för en låt utan häfte', () => {
    assert.deepEqual(haftenForSong(lists, 'z.json'), []);
  });
});

describe('withSongInHaften', () => {
  it('lägger till sist och bevarar ordningen', () => {
    const lists = { a: ['x.json', 'y.json'] };
    assert.deepEqual(withSongInHaften(lists, 'z.json', ['a']), { a: ['x.json', 'y.json', 'z.json'] });
  });

  it('tar bort ur häften som inte är valda', () => {
    const lists = { a: ['x.json', 'y.json'], b: ['y.json'] };
    assert.deepEqual(withSongInHaften(lists, 'y.json', ['a']), { a: ['x.json', 'y.json'], b: [] });
  });

  it('lämnar listan orörd när inget ändras', () => {
    const lists = { a: ['x.json'], b: [] };
    assert.deepEqual(withSongInHaften(lists, 'x.json', ['a']), { a: ['x.json'], b: [] });
  });

  it('duplicerar inte en låt som redan finns', () => {
    const lists = { a: ['x.json'] };
    assert.deepEqual(withSongInHaften(lists, 'x.json', ['a']), { a: ['x.json'] });
  });

  it('muterar inte indata', () => {
    const lists = { a: ['x.json'] };
    withSongInHaften(lists, 'y.json', ['a']);
    assert.deepEqual(lists, { a: ['x.json'] });
  });
});

describe('toggleInHaft', () => {
  it('lägger till sist', () => {
    assert.deepEqual(toggleInHaft(['x.json'], 'y.json', true), ['x.json', 'y.json']);
  });

  it('tar bort utan att röra ordningen på resten', () => {
    assert.deepEqual(toggleInHaft(['x.json', 'y.json', 'z.json'], 'y.json', false), ['x.json', 'z.json']);
  });

  it('duplicerar inte en låt som redan ingår', () => {
    assert.deepEqual(toggleInHaft(['x.json'], 'x.json', true), ['x.json']);
  });

  it('är oförändrad när låten redan saknas', () => {
    assert.deepEqual(toggleInHaft(['x.json'], 'y.json', false), ['x.json']);
  });

  it('muterar inte indata', () => {
    const lista = ['x.json'];
    toggleInHaft(lista, 'y.json', true);
    assert.deepEqual(lista, ['x.json']);
  });
});

describe('sameFileList', () => {
  it('är sann för samma innehåll i samma ordning', () => {
    assert.equal(sameFileList(['a.json', 'b.json'], ['a.json', 'b.json']), true);
    assert.equal(sameFileList([], []), true);
  });

  it('är falsk när ordningen skiljer', () => {
    assert.equal(sameFileList(['a.json', 'b.json'], ['b.json', 'a.json']), false);
  });

  it('är falsk när längden skiljer', () => {
    assert.equal(sameFileList(['a.json'], ['a.json', 'b.json']), false);
    assert.equal(sameFileList(['a.json'], []), false);
  });
});

describe('matchesSongQuery', () => {
  const meta = { title: 'Vem kan segla förutan vind', artist: 'Trad.', filename: 'vem-kan-segla.json' };

  it('matchar allt på tom sökning', () => {
    assert.equal(matchesSongQuery(meta, ''), true);
    assert.equal(matchesSongQuery(meta, '   '), true);
  });

  it('matchar titel oavsett versaler', () => {
    assert.equal(matchesSongQuery(meta, 'SEGLA'), true);
  });

  it('matchar artist och filnamn', () => {
    assert.equal(matchesSongQuery(meta, 'trad'), true);
    assert.equal(matchesSongQuery(meta, 'vem-kan'), true);
  });

  it('är falsk när inget fält matchar', () => {
    assert.equal(matchesSongQuery(meta, 'stilla natt'), false);
  });

  it('klarar poster utan titel och artist', () => {
    assert.equal(matchesSongQuery({ filename: 'x.json' }, 'x'), true);
    assert.equal(matchesSongQuery({ filename: 'x.json' }, 'y'), false);
  });
});

describe('slugifyHaftId', () => {
  it('gör ett id av ett vanligt namn', () => {
    assert.equal(slugifyHaftId('Demestkören'), 'demestkoren');
    assert.equal(slugifyHaftId('Demestkören 2'), 'demestkoren-2');
  });

  it('ersätter svenska tecken och skiljetecken', () => {
    assert.equal(slugifyHaftId('Ödåkra Ängs-kör!'), 'odakra-angs-kor');
  });

  it('trimmar bindestreck i kanterna', () => {
    assert.equal(slugifyHaftId('  Vårkonsert  '), 'varkonsert');
    assert.equal(slugifyHaftId('--Kör--'), 'kor');
  });

  it('faller tillbaka på "haft" när inget blir kvar', () => {
    assert.equal(slugifyHaftId('###'), 'haft');
    assert.equal(slugifyHaftId(''), 'haft');
    assert.equal(slugifyHaftId(null), 'haft');
  });

  it('ger alltid ett id som passerar parseHaftenIndex', () => {
    for (const namn of ['Demestkören', 'Ödåkra Ängs-kör!', '###', 'Kör 2026']) {
      const id = slugifyHaftId(namn);
      assert.deepEqual(parseHaftenIndex([{ id, namn: 'X' }]), [{ id, namn: 'X' }]);
    }
  });
});

describe('uniqueHaftId', () => {
  it('behåller id:t när det är ledigt', () => {
    assert.equal(uniqueHaftId('koren', ['annat']), 'koren');
  });

  it('räknar upp tills det blir ledigt', () => {
    assert.equal(uniqueHaftId('a', ['a']), 'a-2');
    assert.equal(uniqueHaftId('a', ['a', 'a-2']), 'a-3');
  });

  it('betraktar __alla som upptaget', () => {
    assert.equal(uniqueHaftId(ALL_SONGS_ID, []), `${ALL_SONGS_ID}-2`);
  });

  // "index" skulle peka ut songs/haften/index.json — själva häftesregistret.
  it('betraktar index som upptaget', () => {
    assert.equal(uniqueHaftId('index', []), 'index-2');
  });
});

describe('reserverade häftes-id', () => {
  it('parseHaftenIndex kastar poster med id "index"', () => {
    const raw = [{ id: 'index', namn: 'Index' }, { id: 'ok', namn: 'OK' }];
    assert.deepEqual(parseHaftenIndex(raw), [{ id: 'ok', namn: 'OK' }]);
  });

  it('ett häfte som heter "Index" får ett id som inte krockar', () => {
    const id = uniqueHaftId(slugifyHaftId('Index'), ['demestkoren']);
    assert.notEqual(id, 'index');
    assert.deepEqual(parseHaftenIndex([{ id, namn: 'Index' }]), [{ id, namn: 'Index' }]);
  });
});

describe('moveInList', () => {
  it('flyttar framåt och bakåt', () => {
    assert.deepEqual(moveInList(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
    assert.deepEqual(moveInList(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
    assert.deepEqual(moveInList(['a', 'b', 'c'], 1, 0), ['b', 'a', 'c']);
  });

  it('ger en oförändrad kopia vid ogiltiga index', () => {
    const list = ['a', 'b'];
    assert.deepEqual(moveInList(list, -1, 1), list);
    assert.deepEqual(moveInList(list, 0, 5), list);
    assert.deepEqual(moveInList(list, 1, 1), list);
  });

  it('muterar inte indata', () => {
    const list = ['a', 'b', 'c'];
    moveInList(list, 0, 2);
    assert.deepEqual(list, ['a', 'b', 'c']);
  });
});

describe('isValidSongFilename', () => {
  it('accepts lowercase slug filenames', () => {
    assert.equal(isValidSongFilename('amazing_grace.json'), true);
    assert.equal(isValidSongFilename('vem-kan-segla-2.json'), true);
  });

  it('nekar poolens register och mallen', () => {
    assert.equal(isValidSongFilename('index.json'), false);
    assert.equal(isValidSongFilename('template.json'), false);
  });

  it('rejects paths, uppercase, empty names and other extensions', () => {
    for (const f of ['../x.json', 'a/b.json', 'a\\b.json', 'C:x.json', 'Abc.json',
      '.json', 'a.json.bak', 'a.JSON', 'a b.json', '<img>.json', '', null, undefined, 42]) {
      assert.equal(isValidSongFilename(f), false, String(f));
    }
  });
});
