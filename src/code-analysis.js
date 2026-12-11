import { predictOutput } from './output-analysis.js';
import { parser } from '@lezer/python';

export const sampleCode = 'total = 0\nfor i in range(1, 6):\n    total += i\nprint(total)';
export const limits = { lines: 100, characters: 8000 };
const children = node => {
  const items = [];
  for (let child = node?.firstChild; child; child = child.nextSibling) {
    if (child.name !== 'Comment') items.push(child);
  }
  return items;
};
const unknown = 'この部分は確認が必要です。';
const vocabulary = {
  print: ['print()', '組み込み関数', '値を画面に表示する'],
  range: ['range()', '組み込みの型', '整数の並びを表す'],
  len: ['len()', '組み込み関数', '文字や要素の数を調べる'],
  input: ['input()', '組み込み関数', '入力された文字列を受け取る'],
  sum: ['sum()', '組み込み関数', '要素の合計を求める'],
  int: ['int()', '組み込みの型', '整数に変換する'],
  str: ['str()', '組み込みの型', '文字列に変換する'],
  append: ['append()', 'メソッド', 'リストの末尾に要素を一つ追加する'],
  for: ['for', '文', '並びから一つずつ取り出して繰り返す'],
  while: ['while', '文', '条件が成り立つ間、繰り返す'],
  if: ['if', '文', '条件によって処理を選ぶ'],
  def: ['def', '関数定義のキーワード', '関数を作る'],
  return: ['return', '文', '関数を終了し、呼び出し元に値を返す'],
  list: ['list', 'データ型', '順番のある値の集まり'],
  dict: ['dict', 'データ型', 'キーと値を組にした集まり'],
};
const comparisons = {'==':'等しい','!=':'等しくない','<':'より小さい','>':'より大きい','<=':'以下','>=':'以上'};

export function explainCode(code, level = 'easy') {
  code = code.replace(/\r\n?/g, '\n');
  const sourceLines = code.split('\n');
  if (!code.trim()) throw new Error('解説したいPythonコードを入力してね。');
  if (code.length > limits.characters || sourceLines.length > limits.lines) {
    throw new Error('入力上限は100行・8,000文字です。関数や処理のまとまりごとに分けて試してね。');
  }

  const tree = parser.parse(code);
  const starts = [0];
  for (const line of sourceLines.slice(0,-1)) starts.push(starts.at(-1) + line.length + 1);
  const lineAt = position => starts.findLastIndex(start => start <= position);
  const source = node => node ? code.slice(node.from,node.to) : '';
  const short = node => {
    const value = source(node).replace(/\s+/g, ' ');
    return '「' + (value.length > 65 ? value.slice(0,64) + '…' : value) + '」';
  };
  const rows = sourceLines.map(code => ({code, notes:[], depth:0, errorRanges:[]}));
  const terms = new Map();
  const use = key => { if (Object.hasOwn(vocabulary,key)) terms.set(key,vocabulary[key]); };
  const rebound = new Set();
  let aliasesUncertain = false;
  const isBuiltin = name => !aliasesUncertain && !rebound.has(name) && Object.hasOwn(vocabulary,name);
  const errors = new Map();
  tree.iterate({enter(ref) {
    const {name,node,type,from,to} = ref;
    if (['ImportStatement','ScopeStatement','NamedExpression','CapturePattern'].includes(name)) aliasesUncertain = true;
    if (name === 'ParamList') {
      const seen = new Set();
      for (const parameter of children(node).filter(child=>child.name==='VariableName')) {
        const parameterName = source(parameter).normalize('NFKC');
        if (seen.has(parameterName)) errors.set(lineAt(parameter.from)+1,'同じ関数の引数名が重複しています。受け取る値ごとに別の名前を付けてね。');
        seen.add(parameterName);
      }
    }
    if (type.isError) {
      const first = lineAt(from);
      const last = lineAt(Math.max(from,to-1));
      for (let line = first; line <= last; line++) {
        const row = rows[line];
        const start = Math.min(row.code.length, Math.max(0,from-starts[line]));
        const end = Math.min(row.code.length, to-starts[line]);
        if (start < end) row.errorRanges.push([start,end]);
        errors.set(line+1,'この行か直前の行の書き方を確認してね。コロン、かっこ、字下げなどが手がかりになります。');
      }
    }
    if (['AssignStatement','UpdateStatement','ForStatement','FunctionDefinition','ClassDefinition','ParamList','DeleteStatement'].includes(name)) {
      const part = children(node);
      const targets = name === 'ParamList' ? part : name === 'AssignStatement' ? part.slice(0,part.findLastIndex(n=>n.name==='AssignOp')) : part.slice(name==='UpdateStatement'?0:1,name==='UpdateStatement'?1:2);
      for (const target of targets) {
        if (target.name === 'VariableName') rebound.add(source(target));
        else if (name !== 'ParamList') for (const match of source(target).matchAll(/[\p{ID_Start}_][\p{ID_Continue}]*/gu)) rebound.add(match[0]);
      }
    }
  }});
  const note = (node, message, depth) => {
    if (!node) return;
    const row = rows[lineAt(node.from)];
    row.notes.push(message);
    row.depth = Math.max(row.depth,depth);
  };
  const continuation = (node, start) => {
    if (!node || node.to <= node.from) return;
    for (let i = lineAt(node.from) + 1; i <= lineAt(node.to - 1); i++) {
      rows[i].continuation ??= start + 1;
      if (node.name === 'String') rows[i].string = true;
    }
  };
  const callName = node => node?.name === 'CallExpression' && children(node)[0]?.name === 'VariableName' ? source(children(node)[0]) : '';
  const args = node => children(children(node)[1]).filter(n => !['(',')',','].includes(n.name));
  const simpleInt = node => {
    const text = source(node);
    if (!['Number','UnaryExpression'].includes(node?.name) || !/^-?(?:0|[1-9]\d{0,7})$/.test(text)) return null;
    return BigInt(text);
  };
  function range(node) {
    if (callName(node) !== 'range' || !isBuiltin('range')) return null;
    const numbers = args(node).map(simpleInt);
    if (!numbers.length || numbers.length > 3 || numbers.includes(null)) return null;
    const [start,stop,step] = numbers.length === 1 ? [0n,numbers[0],1n] : [numbers[0],numbers[1],numbers[2] ?? 1n];
    if (step === 0n) return {invalid:true};
    const distance = step > 0n ? stop-start : start-stop;
    const size = step > 0n ? step : -step;
    const count = distance > 0n ? (distance+size-1n)/size : 0n;
    return {start,stop,step,count,last:start+(count-1n)*step};
  }
  function describe(node) {
    if (!node) return unknown;
    const part = children(node);
    switch (node.name) {
      case 'ArrayExpression': use('list'); return short(node) + ' のリストを作る';
      case 'DictionaryExpression': use('dict'); return short(node) + ' の辞書を作る';
      case 'ArrayComprehensionExpression': use('list'); return '内包表記でリストを作る。要素の作り方は ' + short(node);
      case 'DictionaryComprehensionExpression': use('dict'); return '内包表記でキーと値を組にして辞書を作る';
      case 'BinaryExpression':
        return part.length === 3 && Object.hasOwn(comparisons,source(part[1]))
          ? short(part[0]) + ' が ' + short(part[2]) + ' と比べて「' + comparisons[source(part[1])] + '」か調べる'
          : short(node) + ' の式を求める';
      case 'CallExpression': {
        const name = callName(node);
        if (!isBuiltin(name) || ['append','list','dict'].includes(name)) return short(part[0]) + ' を呼び出す';
        use(name);
        if (name === 'print') {
          const values = args(node);
          if (values.some(n=>['AssignOp','*','**'].includes(n.name))) return 'print() に値や設定を渡す。表示先や表示の仕方は指定した引数によって変わる';
          return (values.length ? values.map(short).join('、') : '空の行') + ' を画面に表示する';
        }
        if (name === 'range') {
          const values = range(node);
          if (values?.invalid) return '整数の並びを作ろうとするが、間隔が0なので組み込みの range() は ValueError になる';
          if (values?.count === 0n) return '空の整数の並びを作る';
          if (values) return values.start + ' から ' + values.last + ' まで、間隔 ' + values.step + ' の整数の並びを作る';
        }
        return short(node) + ' で' + vocabulary[name][2];
      }
      case 'MemberExpression':
        return part.some(n=>n.name==='[') ? short(part[0]) + ' から添字やキーで値を取り出す' : short(node) + ' の属性を参照する';
      default: return short(node) + ' の値を使う';
    }
  }

  const summaries = [];
  function visit(node, depth = 0, scope = {loop:false,fn:false}) {
    const line = lineAt(node.from) + 1;
    if (node.name === 'StatementGroup') {
      for (const item of children(node)) if (item.name !== ';') visit(item,depth,scope);
      return;
    }
    if (!depth && /^[ \t]/.test(sourceLines[line-1])) errors.set(line,'文の先頭に余分な字下げがあります。');
    if (node.name === 'ReturnStatement' && !scope.fn) errors.set(line,'return は関数の中で使います。');
    if (['BreakStatement','ContinueStatement'].includes(node.name) && !scope.loop) errors.set(line,'この文は繰り返しの本体で使います。');
    const part = children(node);
    const body = part.find(n=>n.name==='Body' || n.name==='MatchBody');
    let message;
    switch (node.name) {
      case 'AssignStatement': {
        const op = part.findIndex(n=>n.name==='AssignOp');
        if (op !== 1 || part.length !== 3) { message = '右側の式の値を、左側の代入先に入れる。'; break; }
        const value = part[2];
        const label = short(part[0]);
        const literal = ['Number','String','Boolean','None','VariableName'].includes(value.name);
        message = literal ? label + ' に ' + short(value) + ' を入れる。'
          : describe(value) + '。その結果を ' + label + ' に入れる。';
        if (source(value) === '0' && part[0].name === 'VariableName') {
          message += ' この行で値を0にそろえてから、後の処理へ進む。';
        }
        if (level !== 'easy') message += ' 左側が代入先で、右側の式を先に評価する。';
        break;
      }
      case 'UpdateStatement':
        message = source(part[1]) === '+='
          ? short(part[0]) + ' に ' + short(part[2]) + ' を足して、' + short(part[0]) + ' を更新する。'
          : short(part[1]) + ' で ' + short(part[0]) + ' を更新する。';
        if (level === 'detail') message += ' 型によっては元のオブジェクト自体が変わることもある。';
        break;
      case 'ForStatement': {
        use('for');
        const at = part.findIndex(n=>n.name==='in');
        const seq = part[at+1];
        const values = range(seq);
        const conditional = body && children(body).some(n=>n.name !== ':' && n.name !== 'PassStatement');
        const detail = values?.invalid ? '範囲の指定にエラーがある。' : values?.count === 0n ? '並びが空なので本体を通らない。'
          : values ? values.start + ' から ' + values.last + ' まで' + (values.step === 1n ? '' : '（間隔 ' + values.step + '）') + '、' + (conditional ? '途中で処理が止まらなければ ' : '') + values.count + ' 回繰り返す。'
          : '回数は並びの中身と途中で抜ける条件によって決まる。';
        if (callName(seq)==='range' && isBuiltin('range')) use('range');
        message = short(seq) + ' から一つずつ取り出し、' + short(part[1]) + ' に入れて、字下げされた処理を繰り返す。' + detail;
        if (level !== 'easy' && values && !values.invalid) message += ' range() の終了値 ' + values.stop + ' は並びに含まれない。';
        break;
      }
      case 'WhileStatement':
        use('while');
        message = short(part[1]) + ' が成り立つ間、字下げされた処理を繰り返す。最初から成り立たなければ0回。';
        if (level !== 'easy') message += ' 本体が一周するごとに条件を確かめ直す。';
        if (level === 'detail') message += ' 条件が偽になる道筋や、途中で抜ける処理があるか確認しよう。';
        break;
      case 'IfStatement':
        use('if');
        message = short(part[1]) + ' が成り立つとき、ここに続く処理を行う。';
        if (level !== 'easy') message += ' 条件は上から順に調べ、最初に成り立った枝だけに進む。';
        break;
      case 'FunctionDefinition': {
        use('def');
        const name = part.find(n=>n.name==='VariableName');
        const params = part.find(n=>n.name==='ParamList');
        message = short(name) + ' という関数を作る。' + (params && source(params)!=='()' ? short(params) + ' は値を受け取るための部分。' : '') + ' 字下げされた中身は関数が呼ばれたときに動く。';
        if (level === 'detail') message += ' デフォルト引数がある場合、その式は関数を定義する時点で評価される。';
        break;
      }
      case 'ReturnStatement':
        use('return');
        message = '関数をここで終え、' + (part[1] ? short(part[1]) : 'None') + ' を呼び出し元に返す。';
        if (level !== 'easy') message += ' 返した値は呼び出した側で受け取れる。表示には print() などが必要。';
        break;
      case 'ExpressionStatement': message = describe(part[0]) + '。'; break;
      case 'TypeDefinition': message = short(part[1]) + ' という型エイリアスを定義する。この書き方は Python 3.12 から使える。'; break;
      case 'ImportStatement': message = 'モジュールやその中の名前を、このコードで使えるようにする。'; break;
      case 'BreakStatement': message = 'いちばん内側の繰り返しから抜ける。'; break;
      case 'ContinueStatement': message = '今回の残りの処理を飛ばして、次の繰り返しへ進む。'; break;
      case 'PassStatement': message = '何も処理せず、そのまま進む。'; break;
      case 'ClassDefinition': message = 'クラスを定義する。字下げされた範囲がクラスの本体。'; break;
      case 'TryStatement': message = 'エラーが起きる可能性のある処理を、字下げした本体で試す。'; break;
      case 'WithStatement': message = '処理に入るときと抜けるときの後片付けなどを、指定した仕組みに任せる。'; break;
      case 'MatchStatement': message = '対象の値を、上から順にパターンと照らし合わせる。Python 3.10から使える。'; break;
      case 'MatchClause': message = 'このパターンに合い、ガード条件があればそれも成り立つときに、ここに続く処理を行う。'; break;
      default: message = unknown;
    }
    if (node.firstChild?.name === 'async') message += ' 非同期処理の定義です。詳しい動きは確認が必要です。';
    note(node,message,depth);
    if (!depth && summaries.length < 3 && message !== unknown) summaries.push(message);
    const start = lineAt(node.from);
    continuation(body ? {from:node.from,to:body.from} : node,start);
    part.forEach((item,index)=>{
      if (item.name === 'Body' || item.name === 'MatchBody') {
        const nested = node.name==='FunctionDefinition' ? {fn:true,loop:false}
          : node.name==='ClassDefinition' ? {fn:false,loop:false}
          : ['ForStatement','WhileStatement'].includes(node.name) && item===body ? {...scope,loop:true} : scope;
        for (const inner of children(item)) if (inner.name !== ':') visit(inner,depth+1,nested);
      } else if (['else','elif','except','finally'].includes(item.name)) {
        const branch = {
          else: node.name==='IfStatement' ? '前の条件がどれも成り立たないときに進む。' : '前の処理の終わり方に応じて実行される else 節。実行条件は親の文を確認しよう。',
          elif:'前の条件が成り立たなければ、' + short(part[index+1]) + ' を調べる。',
          except:'この節が扱う種類の例外が起きたときに進む。',
          finally:'処理を抜けるときに実行する。後片付けなどを書く。',
        };
        note(item,branch[item.name],depth);
        const nextBody = part.slice(index+1).find(n=>n.name==='Body');
        if (nextBody) continuation({from:item.from,to:nextBody.from},lineAt(item.from));
      }
    });
  }
  const statements = children(tree.topNode);
  for (const statement of statements) visit(statement);
  tree.iterate({enter({name,node}) {
    if (name==='Comment') note(node,'コメント。コードのメモで、命令としては動かない。',0);
    if (name==='String') continuation(node,lineAt(node.from));
    if (name==='CallExpression') {
      const key = callName(node);
      if (isBuiltin(key) && !['append','list','dict'].includes(key)) use(key);
    }
  }});
  for (const [index,row] of rows.entries()) {
    if (errors.has(index+1)) {
      row.hasError = true;
      row.notes.unshift('構文エラーの可能性があります。' + errors.get(index+1));
    }
    if (!row.notes.length) row.notes.push(row.string ? '複数行にわたる文字列の一部。'
      : !row.code.trim() ? '読みやすくするための空行。'
      : row.continuation ? row.continuation + ' 行目から続く処理の一部。' : unknown);
    if (row.depth && level !== 'easy' && !row.continuation) row.notes.push('字下げで、上の処理のまとまりに入っている。');
  }

  // Prove output only for a narrow integer-literal print or a complete,
  // side-effect-free arithmetic-series pattern. Never run student code.
  let output;
  const printArg = statement => {
    if (statement?.name !== 'ExpressionStatement') return null;
    const call = children(statement)[0];
    if (callName(call)!=='print' || !isBuiltin('print')) return null;
    const values = args(call);
    return values.length === 1 ? values[0] : null;
  };
  if (!errors.size && statements.length === 1) {
    const value = simpleInt(printArg(statements[0]));
    if (value !== null) output = String(value);
  }
  if (!errors.size && statements.length === 3 && statements[0].name==='AssignStatement' && statements[1].name==='ForStatement') {
    const [target,assign,initial,...rest] = children(statements[0]);
    const [,counter,,seq,body,...tail] = children(statements[1]);
    const [colon,update,...other] = children(body);
    const [sum,operator,increment,...more] = children(update);
    const start = simpleInt(initial);
    const name = source(target);
    const series = range(seq);
    if (assign?.name==='AssignOp' && target?.name==='VariableName' && counter?.name==='VariableName' &&
        colon?.name===':' && body?.name==='Body' && update?.name==='UpdateStatement' &&
        sum?.name==='VariableName' && increment?.name==='VariableName' && source(counter)!==name &&
        !rest.length && !tail.length && !other.length && !more.length && start!==null && series && !series.invalid &&
        source(sum)===name && source(operator)==='+=' && source(increment)===source(counter) && source(printArg(statements[2]))===name) {
      output = String(start + series.count * (series.start + series.last) / 2n);
      rows[lineAt(statements[1].from)].notes[0] = series.count === 0n
        ? '整数の並びが空なので、繰り返しの本体には入らない。'
        : short(counter) + ' に ' + series.start + ' から ' + series.last + ' までの整数を間隔 ' + series.step + ' で順番に入れ、' + series.count + ' 回繰り返す。';
      rows[lineAt(target.from)].notes[0] = '合計を入れる変数 ' + short(target) + ' を ' + short(initial) + ' で用意する。';
    }
  }
  const outputNote = errors.size ? '構文エラーの可能性があるので、該当する行を確認してね。'
    : terms.has('input') ? '入力する内容によって結果が変わるため、表示を一つには決められません。'
    : 'このコードの具体的な出力は確認が必要です。条件や入力、ファイル、ライブラリ、実行環境などによって変わる場合があります。';
  const prediction = predictOutput(tree,code,errors);
  if (prediction.status === 'unknown' && output !== undefined) {
    prediction.status = 'output';
    prediction.output = output + '\n';
  }
  if (prediction.status === 'error') {
    const row = rows[prediction.errorLine-1];
    if (row) {
      row.hasError = true;
      row.notes.unshift(prediction.errorType + ' になる予想です。' + prediction.message);
    }
  }
  const quiz = terms.has('range') ? ['range(3) は、どの整数を表すかな？','0、1、2 の3つ。終了値の3は含まれないよ。']
    : terms.has('return') ? ['return で返した値はどこへ届くかな？','関数を呼び出した場所へ返るよ。']
    : terms.has('while') ? ['while の条件が最初から成り立たないとき、何回繰り返すかな？','0回。本体には入らないよ。']
    : terms.has('if') ? ['if の条件が成り立たないとき、直後の字下げされた部分に入るかな？','入らないよ。elif や else があれば、そちらへ進む場合があるよ。'] : null;
  return {rows,summary:output !== undefined && statements.length === 3
    ? 'はじめに合計を用意し、整数を順番に足していくプログラムです。繰り返しが終わったら、最後の合計を表示します。'
    : summaries.join(' ') || 'コード全体の目的は確認が必要です。行ごとの説明を見てみよう。',terms:[...terms.values()],output,outputNote,quiz,prediction};
}
