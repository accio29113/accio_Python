import { beginnerHelp } from './src/learning-notes.js';
const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const categories = ['組み込み関数','メソッド','文法・キーワード','データ型','演算子','モジュール・ライブラリ','例外処理','ファイル操作','オブジェクト指向','非同期処理','その他の高度な機能'];
const levels = ['初級','中級','上級'];
const purposes = [['画面に文字を表示したい','文字を表示する'],['キーボードから入力したい','キーボードから入力する'],['文字数を調べたい','文字や要素を数える'],['数字を合計したい','数字を合計する'],['繰り返し処理をしたい','繰り返す'],['条件によって処理を変えたい','条件によって処理を変える'],['リストにデータを追加したい','リストにデータを追加する'],['文字列を分割したい','文字列を分割する'],['ファイルを読み書きしたい','ファイルを読み書きする'],['エラーを処理したい','エラーを処理する'],['クラスを作りたい','クラスを作る']];
const aliases = {'print()':'表示する 出力する 画面に表示','len()':'文字を数える 文字数を調べる 文字数 個数 長さ カウント','for':'くりかえし 繰り返し ループ 反復','while':'くりかえし 繰り返し ループ 反復','sum()':'足し算 総和 足す','input()':'入力する ユーザー入力','__init__()':'init() 初期化 コンストラクタ'};
const esc = (s='') => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const normalize = s => String(s).normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const choices = (values, selected) => values.map(x=>'<option'+(x===selected?' selected':'')+'>'+esc(x)+'</option>').join('');
let entries = [], previous = '#home', timer;
const favoriteKey = 'accio-python-dictionary:v1:' + new URL('.', import.meta.url).pathname + ':favorites';
let favorites;
try { favorites = new Set(JSON.parse(localStorage.getItem(favoriteKey) || '[]')); } catch { favorites = new Set(); }
const filters = {q:'',category:'すべて',level:'すべて',sort:'アルファベット順',mode:'名前・説明・目的'};
function say(message) { notice.textContent=message; clearTimeout(timer); timer=setTimeout(()=>notice.textContent='',3500); }
async function loadEntries(path) {
  const response = await fetch(path, { credentials: 'omit', cache: 'no-cache' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '処理に失敗しました。');
  return result;
}
function star(id) {
  const saved=favorites.has(id);
  return '<button type="button" class="star" data-fav="'+esc(id)+'" aria-label="'+(saved?'お気に入りから外す':'お気に入りに追加')+'" aria-pressed="'+saved+'">'+(saved?'★':'☆')+'</button>';
}
function tags(e) { return '<span class="tag '+esc(e.level)+'">'+esc(e.level)+'</span> <span class="tag">'+esc(e.category)+'</span>'; }
function results(only=false) {
  const q=normalize(filters.q).trim().split(/\s+/).filter(Boolean);
  const rows=entries.filter(e=>{
    const haystack=filters.mode==='名前のみ' ? e.name+' '+e.reading : [e.name,e.reading,e.label,e.kana,e.description,e.arguments,e.category,e.kind,aliases[e.name]].join(' ');
    return (!only||favorites.has(e.id)) && (filters.category==='すべて'||e.category===filters.category) && (filters.level==='すべて'||e.level===filters.level) && q.every(token=>normalize(haystack).includes(token));
  }).sort((a,b)=>filters.sort==='五十音順'?a.kana.localeCompare(b.kana,'ja'):a.name.localeCompare(b.name,'en',{sensitivity:'base'}));
  document.querySelector('#count').textContent=rows.length+' 件';
  document.querySelector('#cards').innerHTML=rows.length ? rows.map(e=>'<article class="card"><div class="tags">'+tags(e)+'</div><h3><a class="mono" href="#entry/'+e.id+'">'+esc(e.name)+'</a></h3><p>'+esc(e.label)+'</p>'+star(e.id)+'</article>').join('') : '<div class="panel">該当する項目がありません。検索語を短くするか、絞り込みを変えてみてください。</div>';
}
function listing(only) {
  app.innerHTML=`<section class="hero"><span class="eyebrow${only?'':' hero-school-name'}">${only?'ACCIO PYTHON DICTIONARY':'プログラミング教室アクシオ'}</span><h1>${only?'お気に入り':'Python辞書'}</h1><p>${only?'お気に入りは同じブラウザに保存されます。ほかの端末には送られません。同じPC・同じブラウザのプロフィールを使う人には見えるため、共用PCでは使い終わったら削除してね。':'「これ、どう書くんだっけ？」を、名前ややりたいことから調べよう。'}</p>${only?'<button type="button" data-clear-favorites>お気に入りをすべて消す</button>':''}<form class="search" autocomplete="off"><input type="search" autocomplete="off" id="query" aria-label="辞書を検索" placeholder="例：len、文字を数える、繰り返す" value="${esc(filters.q)}"><button class="primary">検索</button><button type="button" data-search-clear>検索をクリア</button></form></section>
  ${only?'':`<section class="purpose"><h2>何をしたい？</h2><div class="chips">${purposes.map(([label,q])=>'<button data-purpose="'+esc(q)+'">'+esc(label)+'</button>').join('')}</div></section>`}
  <div class="layout" style="margin-top:1rem"><aside class="panel filters"><strong>絞り込み</strong><label>カテゴリー<select data-filter="category">${choices(['すべて',...categories],filters.category)}</select></label><label>難易度<select data-filter="level">${choices(['すべて',...levels],filters.level)}</select></label><label>検索対象<select data-filter="mode">${choices(['名前・説明・目的','名前のみ'],filters.mode)}</select></label><small class="muted">難易度はアクシオの学習の目安です。</small><button data-reset>条件をクリア</button></aside>
  <section><div class="results-head"><h2>${only?'保存した項目':'辞書の項目'} <span class="muted" id="count" aria-live="polite"></span></h2><select aria-label="並び順" data-filter="sort">${choices(['アルファベット順','五十音順'],filters.sort)}</select></div><div id="cards" class="grid"></div></section></div>`;
  const query=document.querySelector('#query');
  query.oninput=()=>{filters.q=query.value;results(only);};
  query.form.onsubmit=event=>{event.preventDefault();results(only);};
  app.querySelectorAll('[data-filter]').forEach(el=>el.onchange=()=>{filters[el.dataset.filter]=el.value;results(only);});
  results(only);
}
function detail(id) {
  const e=entries.find(row=>row.id===id);
  if (!e) { app.innerHTML='<p>項目が見つかりません。</p><a href="#home">辞書に戻る</a>';return; }
  const related=e.related.map(key=>entries.find(row=>row.id===key)).filter(Boolean);
  app.innerHTML=`<div class="article panel"><div class="crumb"><a href="#home">辞書トップ</a> › ${esc(e.category)} › ${esc(e.name)}</div><div class="actions"><a class="pill" href="${previous}">← 前の一覧に戻る</a><button data-fav="${id}" aria-pressed="${favorites.has(id)}">${favorites.has(id)?'★ お気に入り登録済み':'☆ お気に入りに追加'}</button></div><h1 class="mono">${esc(e.name)}</h1>${e.reading?'<p class="muted">読み方 · '+esc(e.reading)+'</p>':''}<div class="tags">${tags(e)}</div><p class="muted">Pythonでの分類 · ${esc(e.kind||"確認が必要です")}</p>
  ${beginnerHelp(e)}<h2>どんな働きをするか</h2><p>${esc(e.description)}</p><h2>基本の書き方</h2><pre><code>${esc(e.syntax)}</code></pre>${e.arguments?'<h2>引数・戻り値など</h2><p>'+esc(e.arguments)+'</p>':''}
  <div class="codehead"><h2>プログラム例</h2><button data-copy="${id}">コードをコピー</button></div><pre tabindex="0"><code>${esc(e.code)}</code></pre>${e.input?'<p>標準入力 · '+esc(e.input)+'</p>':''}<h2>実行結果</h2><pre class="output" tabindex="0"><code>${esc(e.output)}</code></pre>
  <h2>コードの詳しい解説</h2><p>${esc(e.explanation)}</p><h2>注意点・よくある間違い</h2><p>${esc(e.caution)}</p><h2>関連する項目</h2><div class="chips">${related.map(x=>'<a class="pill mono" href="#entry/'+x.id+'">'+esc(x.name)+'</a>').join('')||'関連項目はありません。'}</div>${e.versionNote?'<h2>バージョンによる違い</h2><p>'+esc(e.versionNote)+'</p>':''}<p class="muted">解説の基準 · Python 3.12<br>${e.doc?'<a href="'+esc(e.doc)+'">この項目の公式ドキュメント</a>':'この項目に対応する公式資料は確認が必要です。'}</p></div>`;
}
let readerModule;
async function openReader() {
  previous = '#code-reader';
  app.innerHTML = '<p role="status">コードを読み解く画面を準備しています…</p>';
  try {
    readerModule ??= await import('./assets/code-reader.js');
    if (location.hash === '#code-reader') readerModule.renderReader(app, entries, say);
  } catch {
    if (location.hash === '#code-reader') app.innerHTML = '<p role="alert">画面を読み込めませんでした。ページを再読み込みして、もう一度試してね。</p>';
  }
}
function render() {
  const route=location.hash||'#home';
  if (route.startsWith('#entry/')) detail(route.slice(7));
  else if(route==='#code-reader') openReader();
  else { previous=route==='#favorites'?'#favorites':'#home'; listing(previous==='#favorites'); }
}
app.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button) return;
  const d=button.dataset;
  if(d.fav) {
    const saved=favorites.has(d.fav);
    if(saved) favorites.delete(d.fav); else favorites.add(d.fav);
    try { localStorage.setItem(favoriteKey,JSON.stringify([...favorites])); say(saved?'お気に入りから外しました。':'お気に入りに追加しました。'); }
    catch { say('このブラウザではお気に入りを保存できません。'); }
    if(location.hash.startsWith('#entry/')) detail(d.fav); else results(location.hash==='#favorites');
  }
  if('clearFavorites' in d && confirm('このブラウザのお気に入りをすべて消しますか？')) {
    favorites.clear();
    try { localStorage.removeItem(favoriteKey); say('お気に入りをすべて消しました。'); } catch { say('保存データを消せませんでした。ブラウザのサイトデータ設定を確認してね。'); }
    listing(true);
  }
  if(d.purpose) { filters.q=d.purpose; filters.category='すべて'; filters.level='すべて'; filters.mode='名前・説明・目的'; listing(false); document.querySelector('#count').scrollIntoView({block:'center'}); }
  if('searchClear' in d) {
    Object.assign(filters,{q:'',category:'すべて',level:'すべて',mode:'名前・説明・目的'});
    listing(location.hash==='#favorites');
    document.querySelector('#query').focus();
    say('検索語と絞り込みをクリアしたよ。');
  }
  if('reset' in d) { filters.q=''; filters.category='すべて'; filters.level='すべて'; filters.mode='名前・説明・目的'; listing(location.hash==='#favorites'); }
  if(d.copy) {
    try { await navigator.clipboard.writeText(entries.find(e=>e.id===d.copy).code);say('コードをコピーしました。'); }
    catch { say('コピーできませんでした。コードを選択してコピーしてください。'); }
  }
});
try {
  entries=await loadEntries('./data/entries.json');
  addEventListener('hashchange',()=>{render();scrollTo(0,0);});
  document.querySelector('#go-home').addEventListener('click',event=>{
    Object.assign(filters,{q:'',category:'すべて',level:'すべて',sort:'アルファベット順',mode:'名前・説明・目的'});
    if(location.hash==='#home'||!location.hash) {
      event.preventDefault();
      render();
      scrollTo(0,0);
    }
  });
  render();
} catch(error) { app.textContent='辞書を読み込めませんでした。VS CodeではLive Serverの「Go Live」で開いてね。公開ページでは再読み込みして試してください。'; }
