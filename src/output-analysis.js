// Predict a bounded subset from syntax nodes and known literal values.
// Student code is never handed to Python, eval, Function, a filesystem or a network API.
const children = node => {
  const result = [];
  for (let child = node?.firstChild; child; child = child.nextSibling) {
    if (child.name !== 'Comment') result.push(child);
  }
  return result;
};
class Uncertain extends Error {}
class PredictedError extends Error {
  constructor(type, message, line) { super(message); this.type = type; this.line = line; }
}
class ReturnValue { constructor(value) { this.value = value; } }
const float = value => ({float:value});
const isFloat = value => value !== null && typeof value === 'object' && Object.hasOwn(value,'float');
const isInt = value => typeof value === 'bigint' || typeof value === 'boolean';
const int = value => typeof value === 'boolean' ? BigInt(value) : value;
const numeric = value => isInt(value) || isFloat(value);
const asNumber = value => isFloat(value) ? value.float : Number(value);
const truth = value => value?.range ? value.range.length > 0 : Array.isArray(value) || typeof value === 'string' ? value.length > 0
  : value instanceof Map ? value.size > 0 : isFloat(value) ? value.float !== 0 : !!value;

function represent(value, nested = false, depth = 0) {
  if (depth > 15) throw new Uncertain('入れ子が深いため、表示結果の確認が必要です。');
  if (value === null) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'bigint') return String(value);
  if (isFloat(value)) {
    const n = value.float;
    if (!Number.isFinite(n) || Math.abs(n) >= 1e15 || n !== 0 && Math.abs(n) < 0.0001) throw new Uncertain('小数の表示形式を確認する必要があります。');
    return Object.is(n,-0) ? '-0.0' : Number.isInteger(n) ? n+'.0' : String(n);
  }
  if (typeof value === 'string') {
    if (!nested) return value;
    const quote = value.includes("'") && !value.includes('"') ? '"' : "'";
    if (/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(value)) throw new Uncertain('文字列の表示形式を確認する必要があります。');
    return quote+value.replaceAll('\\','\\\\').replaceAll(quote,'\\'+quote).replaceAll('\n','\\n').replaceAll('\r','\\r').replaceAll('\t','\\t')+quote;
  }
  if (Array.isArray(value)) return '['+value.map(v=>represent(v,true,depth+1)).join(', ')+']';
  if (value instanceof Map) return '{'+[...value].map(([key,v])=>represent(key,true,depth+1)+': '+represent(v,true,depth+1)).join(', ')+'}';
  throw new Uncertain('この値の表示には確認が必要です。');
}

export function predictOutput(tree, code, syntaxErrors) {
  if (syntaxErrors.size) {
    const [line,message] = syntaxErrors.entries().next().value;
    return {status:'syntax-error',errorType:'SyntaxError の可能性',errorLine:line,message,output:''};
  }
  const text = node => {
    const value = code.slice(node.from,node.to);
    return node.name === 'VariableName' ? value.normalize('NFKC') : value;
  };
  const line = node => code.slice(0,node.from).split('\n').length;
  const fail = (node,type,message) => { throw new PredictedError(type,message,line(node)); };
  const unsure = message => { throw new Uncertain(message || 'この書き方の答えを正確に求めるには確認が必要です。'); };
  let budget = 6000;
  let callDepth = 0;
  let output = '';
  const tick = () => { if (--budget < 0) unsure('繰り返しや計算が多いため、答えの確認が必要です。無限ループかどうかも確認してね。'); };
  const append = value => {
    if (output.length + value.length > 12000) unsure('表示される文字が多いため、短く分けて確認してね。');
    output += value;
  };
  const bound = value => {
    if (typeof value==='bigint' && value.toString().length > 1000) unsure('数が大きいため、答えの確認が必要です。');
    if ((typeof value==='string'||Array.isArray(value)) && value.length>2000) unsure('データが多いため、答えの確認が必要です。');
    return value;
  };
  const equal = (a,b) => {
    if (numeric(a) && numeric(b) && (!isInt(a)||!isInt(b)) &&
        (isInt(a)&&Math.abs(Number(a))>Number.MAX_SAFE_INTEGER || isInt(b)&&Math.abs(Number(b))>Number.MAX_SAFE_INTEGER)) unsure();
    if (numeric(a) && numeric(b)) return isInt(a)&&isInt(b) ? int(a)===int(b) : asNumber(a)===asNumber(b);
    if (Array.isArray(a) && Array.isArray(b)) return a.length===b.length && a.every((v,i)=>equal(v,b[i]));
    if (a instanceof Map || b instanceof Map) unsure('辞書どうしの比較は確認が必要です。');
    if (a !== null && typeof a==='object' || b !== null && typeof b==='object') unsure('この値どうしの比較は確認が必要です。');
    return a===b;
  };
  function binary(op,a,b,node) {
    if (numeric(a) && numeric(b) && (!isInt(a)||!isInt(b)) &&
        (isInt(a) && Math.abs(Number(a)) > Number.MAX_SAFE_INTEGER || isInt(b) && Math.abs(Number(b)) > Number.MAX_SAFE_INTEGER)) unsure('大きな整数と小数の比較・計算は確認が必要です。');
    if (['==','!='].includes(op)) return op==='==' ? equal(a,b) : !equal(a,b);
    if (['<','>','<=','>='].includes(op)) {
      if (!(numeric(a)&&numeric(b))) unsure('この種類の値の比較は確認が必要です。');
      const left=isInt(a)&&isInt(b)?int(a):asNumber(a), right=isInt(a)&&isInt(b)?int(b):asNumber(b);
      return op==='<'?left<right:op==='>'?left>right:op==='<='?left<=right:left>=right;
    }
    if (op==='+' && typeof a==='string' && typeof b==='string') return bound(a+b);
    if (op==='+' && Array.isArray(a) && Array.isArray(b)) return bound([...a,...b]);
    if (op==='*' && (typeof a==='string'||Array.isArray(a)) && isInt(b)) {
      const count=int(b);
      if (count>500n) unsure('繰り返す回数が多いため、確認が必要です。');
      return bound(typeof a==='string'?a.repeat(Math.max(0,Number(count))):Array.from({length:Math.max(0,Number(count))},()=>a).flat());
    }
    if (op==='*' && isInt(a) && (typeof b==='string'||Array.isArray(b))) return binary(op,b,a,node);
    if (op==='%' && typeof a==='string') unsure('文字列の整形結果は確認が必要です。');
    if (!numeric(a)||!numeric(b)) fail(node,'TypeError','この組み合わせの値には、その計算記号を使えません。文字列と数を混ぜていないか確認してね。');
    if (['/','//','%'].includes(op) && !truth(b)) fail(node,'ZeroDivisionError','0で割ろうとしています。割る数を確認してね。');
    if (!isInt(a)||!isInt(b)||op==='/') {
      if (!['+','-','*','/'].includes(op)) unsure('この小数の計算結果は確認が必要です。');
      const x=asNumber(a),y=asNumber(b);
      if (isInt(a)&&Math.abs(x)>Number.MAX_SAFE_INTEGER||isInt(b)&&Math.abs(y)>Number.MAX_SAFE_INTEGER) unsure();
      return float(op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:x/y);
    }
    const x=int(a),y=int(b);
    switch(op) {
      case '+': return bound(x+y);
      case '-': return bound(x-y);
      case '*': return bound(x*y);
      case '//': return x/y - (x%y!==0n && (x<0n)!==(y<0n)?1n:0n);
      case '%': return (x%y+y)%y;
      case '**':
        if (y<0n || y>100n || x.toString().length>100) unsure('このべき乗の結果は確認が必要です。');
        return bound(x**y);
      default: unsure();
    }
  }
  const args = node => {
    const nodes=children(node);
    if (nodes[0]?.name!=='('||nodes.at(-1)?.name!==')') unsure();
    const values=nodes.slice(1,-1);
    if (values.some(n=>['AssignOp','*','**','⚠','for'].includes(n.name))) unsure('名前付き引数・展開・ジェネレーター式を使う呼び出しの答えは確認が必要です。');
    return values.filter(n=>n.name!==',');
  };
  const lookup = (name, scope, node) => {
    for (let current=scope;current;current=current.parent) if (current.values.has(name)) {
      const value=current.values.get(name);
      if (value===UNBOUND) fail(node,'UnboundLocalError','この関数の中で、値を入れる前の変数を使っています。');
      return value;
    }
    if (name.startsWith('__')) unsure('実行環境が用意する名前は確認が必要です。');
    if (BUILTINS.has(name)) return {builtin:name};
    fail(node,'NameError','「'+name+'」という名前が見つかりません。スペルと、値を入れる行の順番を確認してね。');
  };
  const UNBOUND=Symbol('unbound');
  const BUILTINS=new Set(["ArithmeticError", "AssertionError", "AttributeError", "BaseException", "BaseExceptionGroup", "BlockingIOError", "BrokenPipeError", "BufferError", "BytesWarning", "ChildProcessError", "ConnectionAbortedError", "ConnectionError", "ConnectionRefusedError", "ConnectionResetError", "DeprecationWarning", "EOFError", "Ellipsis", "EncodingWarning", "EnvironmentError", "Exception", "ExceptionGroup", "False", "FileExistsError", "FileNotFoundError", "FloatingPointError", "FutureWarning", "GeneratorExit", "IOError", "ImportError", "ImportWarning", "IndentationError", "IndexError", "InterruptedError", "IsADirectoryError", "KeyError", "KeyboardInterrupt", "LookupError", "MemoryError", "ModuleNotFoundError", "NameError", "None", "NotADirectoryError", "NotImplemented", "NotImplementedError", "OSError", "OverflowError", "PendingDeprecationWarning", "PermissionError", "ProcessLookupError", "RecursionError", "ReferenceError", "ResourceWarning", "RuntimeError", "RuntimeWarning", "StopAsyncIteration", "StopIteration", "SyntaxError", "SyntaxWarning", "SystemError", "SystemExit", "TabError", "TimeoutError", "True", "TypeError", "UnboundLocalError", "UnicodeDecodeError", "UnicodeEncodeError", "UnicodeError", "UnicodeTranslateError", "UnicodeWarning", "UserWarning", "ValueError", "Warning", "ZeroDivisionError", "__build_class__", "__debug__", "__doc__", "__import__", "__loader__", "__name__", "__package__", "__spec__", "abs", "aiter", "all", "anext", "any", "ascii", "bin", "bool", "breakpoint", "bytearray", "bytes", "callable", "chr", "classmethod", "compile", "complex", "copyright", "credits", "delattr", "dict", "dir", "divmod", "enumerate", "eval", "exec", "exit", "filter", "float", "format", "frozenset", "getattr", "globals", "hasattr", "hash", "help", "hex", "id", "input", "int", "isinstance", "issubclass", "iter", "len", "license", "list", "locals", "map", "max", "memoryview", "min", "next", "object", "oct", "open", "ord", "pow", "print", "property", "quit", "range", "repr", "reversed", "round", "set", "setattr", "slice", "sorted", "staticmethod", "str", "sum", "super", "tuple", "type", "vars", "zip"]);
  function expression(node,scope) {
    tick();
    if (!node) unsure();
    const part=children(node),raw=text(node);
    switch(node.name) {
      case 'Number':
        if (!/^(?:0|[1-9](?:_?[0-9])*)$/.test(raw) || raw.length>200) unsure('この数の表記は確認が必要です。');
        return BigInt(raw.replaceAll('_',''));
      case 'Boolean': return raw==='True';
      case 'None': return null;
      case 'String': {
        if (!/^(['"])(?:[^\\\r\n]|\\[\\'"nrt])*\1$/.test(raw) || raw.slice(1,-1).includes(raw[0])) unsure('この文字列の書き方は確認が必要です。');
        return raw.slice(1,-1).replace(/\\([\\'"nrt])/g,(_,ch)=>({n:'\n',r:'\r',t:'\t'}[ch]??ch));
      }
      case 'VariableName': return lookup(raw,scope,node);
      case 'ParenthesizedExpression':
        if (part.length!==3) unsure();
        return expression(part[1],scope);
      case 'UnaryExpression': {
        const op=text(part[0]),value=expression(part[1],scope);
        if (op==='not') return !truth(value);
        if (!numeric(value)) fail(node,'TypeError','この値には符号の計算を使えません。');
        if (isFloat(value)) {
          if (op==='~') fail(node,'TypeError','ビットの反転には整数を使います。');
          return float(op==='-'?-value.float:value.float);
        }
        return op==='-'?-int(value):op==='+'?int(value):op==='~'?~int(value):unsure();
      }
      case 'BinaryExpression': {
        if (part.length!==3) unsure('連続した比較など、この式の答えは確認が必要です。');
        const op=text(part[1]),a=expression(part[0],scope);
        if (op==='and') return truth(a)?expression(part[2],scope):a;
        if (op==='or') return truth(a)?a:expression(part[2],scope);
        if (!['+','-','*','/','//','%','**','==','!=','<','>','<=','>='].includes(op)) unsure();
        return binary(op,a,expression(part[2],scope),node);
      }
      case 'ArrayExpression':
        return part.slice(1,-1).filter(n=>n.name!==',').map(n=>expression(n,scope));
      case 'DictionaryExpression': {
        const result=new Map(),items=part.slice(1,-1).filter(n=>n.name!==',');
        for (let i=0;i<items.length;i+=3) {
          if (items[i+1]?.name!==':') unsure();
          const key=expression(items[i],scope);
          if (!(typeof key==='string'||typeof key==='bigint')) unsure('この辞書のキーは確認が必要です。');
          result.set(key,expression(items[i+2],scope));
        }
        return result;
      }
      case 'MemberExpression': {
        if (part.length!==4||part[1].name!=='['||part[3].name!==']') unsure('メソッドなどの動きは確認が必要です。');
        const value=expression(part[0],scope);
        let key=expression(part[2],scope);
        if (value instanceof Map) {
          if(isFloat(key))unsure('小数の辞書キーは確認が必要です。');
          if(typeof key==='boolean')key=int(key);
          if (!value.has(key)) fail(node,'KeyError','辞書に「'+represent(key)+'」というキーがありません。');
          return value.get(key);
        }
        if (!Array.isArray(value)&&typeof value!=='string') unsure();
        if (!isInt(key)) fail(node,'TypeError','位置の番号には整数を使います。');
        const values=typeof value==='string'?[...value]:value;
        const index=int(key)<0n?BigInt(values.length)+int(key):int(key);
        if(index<0n||index>=BigInt(values.length)) fail(node,'IndexError','リストや文字列に、その位置の値がありません。先頭の番号は0です。');
        return values[Number(index)];
      }
      case 'CallExpression': {
        const callee=expression(part[0],scope);
        const values=args(part[1]).map(n=>expression(n,scope));
        if (callee?.builtin) return builtin(callee.builtin,values,node);
        if (!callee?.functionNode) unsure('呼び出したものの動きは確認が必要です。');
        if (++callDepth>15) unsure('関数の呼び出しが深いため、確認が必要です。');
        const {params,body}=callee;
        if(values.length!==params.length) fail(node,'TypeError','関数に渡す値の数が、受け取る名前の数と合っていません。');
        const local={values:new Map(params.map((name,i)=>[name,values[i]])),parent:callee.scope};
        for (const name of callee.locals) if(!local.values.has(name)) local.values.set(name,UNBOUND);
        try { statement(body,local); return null; }
        catch(error){if(error instanceof ReturnValue)return error.value;throw error;}
        finally{callDepth--;}
      }
      default: unsure();
    }
  }
  function builtin(name,values,node) {
    const count=(min,max=min)=>{
      if(values.length<min||values.length>max)fail(node,'TypeError','「'+name+'」に渡す値の数を確認してね。');
    };
    switch(name) {
      case 'print': append(values.map(value=>represent(value)).join(' ')+'\n'); return null;
      case 'input': unsure('input() に入力する内容によって答えが変わります。');
      case 'range': {
        count(1,3);
        if(values.some(v=>!isInt(v)))fail(node,'TypeError','range() の開始・終了・間隔には整数を使います。');
        const nums=values.map(int),start=nums.length===1?0n:nums[0],end=nums.length===1?nums[0]:nums[1],step=nums[2]??1n;
        if(step===0n)fail(node,'ValueError','range() の間隔を0にはできません。');
        const result=[];
        for(let n=start;step>0n?n<end:n>end;n+=step){tick();if(result.length>=500)unsure('繰り返す回数が多いため確認が必要です。');result.push(n);}
        return {range:result};
      }
      case 'len':
        count(1);
        if(typeof values[0]==='string')return BigInt([...values[0]].length);
        if(Array.isArray(values[0]))return BigInt(values[0].length);
        if(values[0] instanceof Map)return BigInt(values[0].size);
        if(values[0]?.range)return BigInt(values[0].range.length);
        fail(node,'TypeError','この値には len() で数える長さがありません。');
        break;
      case 'bool': count(0,1);return values.length?truth(values[0]):false;
      case 'str': count(0,1);return values.length?represent(values[0]):'';
      case 'int':
        count(0,1);
        if(!values.length)return 0n;
        if(isInt(values[0]))return int(values[0]);
        if(typeof values[0]==='string') {
          const raw=values[0].trim();
          if(/^[+-]?[0-9](?:_?[0-9])*$/.test(raw) && raw.length<200) return BigInt(raw.replaceAll('_',''));
          if(/^[\x00-\x7f]*$/.test(raw) && raw.length<200) fail(node,'ValueError','この文字列は整数に変えられません。数字の文字列になっているか確認してね。');
        }
        unsure('この値を整数に変換した結果は確認が必要です。');
        break;
      case 'abs':
        count(1);
        if(!numeric(values[0]))fail(node,'TypeError','abs() には対応する数などを渡します。');
        return isFloat(values[0])?float(Math.abs(values[0].float)):int(values[0])<0n?-int(values[0]):int(values[0]);
      case 'list': count(0,1);return values.length?iterable(values[0]).slice():[];
      case 'sum': {
        count(1,2);
        const sequence=iterable(values[0]);
        let total=values[1]??0n;
        if(!numeric(total))unsure();
        for(const value of sequence){tick();if(!numeric(value))unsure();total=binary('+',total,value,node);}
        return total;
      }
      case 'max': case 'min': {
        count(1,100);
        const sequence=values.length===1?iterable(values[0]):values;
        if(!sequence.length)fail(node,'ValueError','値が1つもないため、最大・最小を決められません。');
        if(!sequence.every(v=>isInt(v)))unsure();
        return sequence.reduce((a,b)=>(name==='max'?int(a)>=int(b):int(a)<=int(b))?a:b);
      }
      default: unsure();
    }
  }
  function iterable(value) {
    if(Array.isArray(value))return value;
    if(typeof value==='string')return [...value];
    if(value?.range)return value.range;
    unsure('この値から順に取り出す方法は確認が必要です。');
  }
  function statement(node,scope) {
    tick();
    const part=children(node);
    switch(node.name) {
      case 'Script': case 'Body':
        for(const item of part)if(item.name!==':')statement(item,scope);
        return;
      case 'PassStatement': return;
      case 'ExpressionStatement': expression(part[0],scope);return;
      case 'AssignStatement':
        if(part.length!==3||part[0].name!=='VariableName'||part[1].name!=='AssignOp')unsure('この代入の書き方は確認が必要です。');
        scope.values.set(text(part[0]),expression(part[2],scope));return;
      case 'UpdateStatement': {
        if(part.length!==3||part[0].name!=='VariableName')unsure();
        const op=text(part[1]).slice(0,-1),name=text(part[0]),a=lookup(name,scope,node),b=expression(part[2],scope);
        if(Array.isArray(a)||Array.isArray(b))unsure('リストを更新する処理は確認が必要です。');
        scope.values.set(name,binary(op,a,b,node));return;
      }
      case 'IfStatement':
        for(let i=0;i<part.length;) {
          const keyword=part[i].name;
          if(keyword==='else'){statement(part[i+1],scope);return;}
          if(!['if','elif'].includes(keyword)||part[i+2]?.name!=='Body')unsure();
          if(truth(expression(part[i+1],scope))){statement(part[i+2],scope);return;}
          i+=3;
        }
        return;
      case 'ForStatement': {
        if(part.length!==5||part[1].name!=='VariableName'||part[2].name!=='in'||part[4].name!=='Body')unsure();
        for(const value of iterable(expression(part[3],scope))){
          tick();scope.values.set(text(part[1]),value);statement(part[4],scope);
        }
        return;
      }
      case 'WhileStatement':
        if(part.length!==3||part[2].name!=='Body')unsure();
        while(truth(expression(part[1],scope))){tick();statement(part[2],scope);}
        return;
      case 'FunctionDefinition': {
        if(part.length!==4||part[0].name!=='def'||part[1].name!=='VariableName'||part[2].name!=='ParamList')unsure();
        const params=children(part[2]).slice(1,-1).filter(n=>n.name!==',');
        if(params.some(n=>n.name!=='VariableName'))unsure();
        const locals=new Set();
        function localNames(n) {
          if(['ScopeStatement','FunctionDefinition','ClassDefinition','ImportStatement','NamedExpression'].includes(n.name))unsure('この関数の名前の扱いは確認が必要です。');
          if(['AssignStatement','UpdateStatement','ForStatement'].includes(n.name)) {
            const target=children(n)[n.name==='ForStatement'?1:0];
            if(target?.name!=='VariableName')unsure();
            locals.add(text(target));
          }
          for(const child of children(n))localNames(child);
        }
        localNames(part[3]);
        scope.values.set(text(part[1]),{functionNode:node,params:params.map(text),body:part[3],scope,locals});return;
      }
      case 'ReturnStatement':
        if(part.length>2)unsure();
        throw new ReturnValue(part.length===2?expression(part[1],scope):null);
      default: unsure('この処理を含むコードの答えは確認が必要です。');
    }
  }
  try {
    statement(tree.topNode,{values:new Map(),parent:null});
    return {status:'output',output};
  } catch(error) {
    if(error instanceof PredictedError)return {status:'error',errorType:error.type,errorLine:error.line,message:error.message,output};
    return {status:'unknown',message:error instanceof Uncertain?error.message:'このコードの答えには確認が必要です。',output:''};
  }
}
