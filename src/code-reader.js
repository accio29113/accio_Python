import { findSampleResults } from './sample-results.js';
import { wordHelp } from './learning-notes.js';
import { explainCode, limits, sampleCode } from './code-analysis.js';

const escape = text => String(text).replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[ch]);
const state = { code:'', level:'easy', result:null };

function renderCodeLine(row) {
  if (!row.hasError) return escape(row.code || ' ');
  const red = text => '<span class="reader-error-text">' + escape(text) + '</span>';
  if (!row.errorRanges.length) return red(row.code || ' ');
  let markup = '';
  let offset = 0;
  for (const [start,end] of [...row.errorRanges].sort((a,b)=>a[0]-b[0])) {
    if (end <= offset) continue;
    markup += escape(row.code.slice(offset,start)) + red(row.code.slice(Math.max(offset,start),end));
    offset = end;
  }
  return markup + escape(row.code.slice(offset));
}

export function renderReader(root, entries, say) {
  root.innerHTML = `<div class="reader article panel">
    <p class="eyebrow">PYTHON CODE READER</p>
    <h1>このコード、どういう意味？</h1>
    <p>わからないPythonコードを貼り付けてみよう！ 1行ずつ、やさしく説明するよ。</p>
    <form class="reader-form" novalidate>
      <label for="reader-source"><strong>Pythonコード</strong></label>
      <p class="muted" id="reader-privacy">パスワードや個人情報は貼り付けないでね。コードはこのブラウザ内で解析し、外部へ送信しません。</p>
      <textarea id="reader-source" class="mono" rows="9" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-describedby="reader-privacy reader-limits"></textarea>
      <p class="muted" id="reader-limits">上限 ${limits.lines} 行・${limits.characters.toLocaleString('ja-JP')} 文字。構文をもとに解説します。対応外の書き方や判断できない動きは「確認が必要」と表示します。</p>
      <div class="actions">
        <button type="button" id="reader-sample">サンプルを入れる</button>
        <button type="button" id="reader-clear">クリア</button>
      </div>
      <label for="reader-level"><strong>解説のくわしさ</strong></label>
      <select id="reader-level">
        <option value="easy">やさしく</option><option value="normal">ふつう</option><option value="detail">くわしく</option>
      </select>
      <button type="submit" class="primary">コードを解説する</button>
      <div class="error" role="alert"></div>
      <div class="reader-status" role="status"></div>
    </form>
    <div id="reader-result"></div>
    <p class="muted">解説の基準は Python 3.12 です。<a href="https://docs.python.org/ja/3/" rel="noreferrer">Python 3 公式ドキュメント</a></p>
  </div>`;
  const form = root.querySelector('form');
  const code = form.querySelector('textarea');
  const level = form.querySelector('select');
  const submit = form.querySelector('[type=submit]');
  const status = form.querySelector('[role=status]');
  const alert = form.querySelector('[role=alert]');
  const result = root.querySelector('#reader-result');
  code.value = state.code;
  level.value = state.level;
  let revision = 0;

  function resetResult() {
    revision++;
    state.result = null;
    result.replaceChildren();
    status.textContent = '';
    alert.textContent = '';
    submit.disabled = false;
  }
  function setCode(value) {
    state.code = code.value = value;
    resetResult();
    code.focus();
  }
  form.querySelector('#reader-sample').onclick = () => setCode(sampleCode);
  form.querySelector('#reader-clear').onclick = () => setCode('');
  code.oninput = () => { state.code = code.value; resetResult(); };
  level.onchange = () => { state.level = level.value; resetResult(); };

  function showResult(data) {
    const referenceResults = findSampleResults(state.code,entries);
    const referenceHTML = referenceResults.map(reference=>
      '<section class="reader-reference-result"><h3>辞書の例題で確認した実行結果</h3><p>'
      + (reference.id ? '<a href="#entry/'+encodeURIComponent(reference.id)+'">'+escape(reference.name)+'</a>' : escape(reference.name))
      + ' の例題とコードが一致しています。</p>'
      + (reference.input ? '<p>入力する値 · <code>'+escape(reference.input)+'</code></p>' : '')
      + (reference.includesInput ? '<p>入力した文字も含めた実行例です。</p>' : '')
      + (reference.output === '' ? '<p>画面への表示はありません。</p>'
        : '<pre class="output"><code>'+escape(reference.output)+'</code></pre>')
      + '<p class="muted">辞書に掲載された実行例です。入力値や、ファイル・実行環境などの条件が変わると結果が変わる場合があります。貼り付けたコードは実行していません。</p></section>'
    ).join('');
    const termLinks = data.terms.map(([name, type, help])=>{
      const entry = entries.find(item=>item.name===name);
      const label = '<code>' + escape(name) + '</code>';
      return '<li>' + (entry ? '<a href="#entry/' + encodeURIComponent(entry.id) + '">' + label + '</a>' : label)
        + ' <span class="tag">' + escape(type) + '</span> ' + escape(help) + '</li>';
    }).join('');
    const fold = data.rows.length > 18;
    const lineCards = data.rows.map((row,index)=>{
      const heading = '<span class="reader-number">' + (index+1) + '</span><code>' + renderCodeLine(row) + '</code>'
        + (row.hasError ? '<span class="reader-error-label">要確認</span>' : '');
      const notes = '<div class="reader-notes">' + row.notes.map(note=>'<p>'+escape(note)+'</p>').join('')+'</div>';
      return fold
        ? '<details class="reader-line"'+(index < 5 || row.hasError ? ' open' : '')+'><summary>'+heading+'</summary>'+notes+'</details>'
        : '<article class="reader-line" tabindex="0"><div class="reader-line-head">'+heading+'</div>'+notes+'</article>';
    }).join('');
    result.innerHTML = `<h2 tabindex="-1">① このプログラムは何をするの？</h2>
      <p>${escape(data.summary)}</p>
      ${wordHelp([data.summary,...data.rows.flatMap(row=>row.notes)].join(" "))}
      <div class="codehead reader-codehead"><h2>② 1行ずつ見てみよう！</h2><button type="button" id="reader-copy">コードをコピー</button></div>
      ${fold ? '<p class="muted">行を押すと解説を開いたり閉じたりできるよ。</p>' : ''}
      <div class="reader-lines">${lineCards}</div>
      <h2>③ 実行するとどうなる？</h2>
      ${referenceResults.length ? referenceHTML : `<p class="muted">実行結果の予想です。入力コードを実際には実行せず、読み取れる範囲で答えを求めています。</p>
      ${data.prediction.status === 'output'
        ? (data.prediction.output === '' ? '<p>画面への表示はありません。変数への代入や、return で値を返すだけでは画面には表示されないよ。</p>'
          : '<p>表示される答え</p><pre class="output"><code>'+escape(data.prediction.output)+'</code></pre>')
        : data.prediction.status === 'error' || data.prediction.status === 'syntax-error'
          ? '<div class="reader-error-result" role="note"><h3>エラーになる予想です</h3><p>'+escape(data.prediction.errorType)+'（'+data.prediction.errorLine+'行目）</p><p>'+escape(data.prediction.message)+'</p>'
            +(data.prediction.output ? '<p>エラーになる前の表示</p><pre class="output"><code>'+escape(data.prediction.output)+'</code></pre><p>その後はエラーで止まるため、続きの答えは表示されません。</p>'
              : '<p>答えを表示する前に、エラーで止まる予想です。</p>')+'</div>'
          : '<p>'+escape(data.prediction.message)+' エラーがあるかどうかも含め、ここでは断定できません。</p>'} `}
      <h2>④ 覚えておこう！</h2>
      ${termLinks ? '<ul class="reader-terms">'+termLinks+'</ul>' : '<p>このコードでは、表示できる用語が見つかりませんでした。</p>'}
      <h2>⑤ ちょっと考えてみよう！</h2>
      ${data.quiz ? '<p>'+escape(data.quiz[0])+'</p><details class="reader-quiz"><summary class="pill">答えを見る</summary><p>'+escape(data.quiz[1])+'</p></details>'
        : '<p>気になる行を選んで、何のために書いてあるか考えてみよう。</p>'}`;
    result.querySelector('#reader-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(state.code);
        say('コードをコピーしたよ。');
      } catch {
        say('コピーできなかったので、入力欄のコードを選択したよ。');
        code.focus();
        code.select();
      }
    };
  }
  if (state.result) showResult(state.result);
  form.onsubmit = async event => {
    event.preventDefault();
    resetResult();
    const active = revision;
    submit.disabled = true;
    status.textContent = 'コードを読み解いているよ…';
    await new Promise(resolve=>setTimeout(resolve,50));
    if (!form.isConnected || active !== revision) return;
    try {
      state.result = explainCode(state.code,state.level);
      showResult(state.result);
      status.textContent = '解説ができたよ。';
      result.querySelector('h2').focus();
    } catch (error) {
      alert.textContent = /^解説したい|^入力上限/.test(error.message) ? error.message
        : 'コードを解析できませんでした。短く分けるか、書き方を確認してもう一度試してね。';
      status.textContent = '';
    } finally {
      submit.disabled = false;
    }
  };
}
