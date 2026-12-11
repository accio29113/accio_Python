import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {explainCode,sampleCode} from '../src/code-analysis.js';

// Execute only these author-written fixtures in Python, never visitor input.
const fixtures = [
  sampleCode,
  'print(2 + 3 * 4)',
  'print(7/2, 4/2, -1/2)',
  'print(True, False, None, "はな")',
  'print(len("🍎ねこ"), len([1,2]))',
  'print(sum(range(1,6)))',
  'print(max(True,1), min(1,True))',
  'print(bool(range(0)), bool([]), bool(""), bool(0))',
  'print("ab"*3, 3*"ab")',
  'print([[1]]*2)',
  'print([1,2] + [3])',
  'x=[1,2]\nprint(x[-1])',
  'print({"a":1, "b":2})',
  'print({1:"a"}[True])',
  'print(1 == True, [1,2] == [1,2])',
  'print(int("1_000"), int("+12"))',
  'print(abs(-3))',
  'x=2\nx*=3\nprint(x)',
  'if False:\n print("a")\nelif 1<2:\n print("b")\nelse:\n print("c")',
  'n=0\nwhile n<3:\n print(n)\n n+=1',
  'def twice(x):\n return x*2\nprint(twice(4))',
  'def show(x):\n print(x)\nprint(show(4))',
  'def add(a,b):\n return a+b\nprint(add(3,4))',
  'x=3\ndef f():\n return x\nx=4\nprint(f())',
  'def f():\n print(x)\n x=1\nx=9\nf()',
  'x=2',
  'K=3\nprint(K)',
  'ｎ=4\nprint(n)',
  '点数=8\nprint(点数)',
  'print(1/0)',
  'print("start")\nprint(1/0)\nprint("end")',
  'print(score)',
  'print([1][3])',
  'print({"a":1}["b"])',
  'print(1+"a")',
  'print(len(3))',
  'print(range(1,3,0))',
  'print(int("abc"))',
  'print(~(1/2))',
  'print(sum(1))', // Unsupported iterable is intentionally left uncertain.
];
for (const a of [-8,-7,-1,0,1,7,8]) {
  for (const b of [-3,-2,2,3]) fixtures.push('print('+a+' // '+b+', '+a+' % '+b+')');
}
const oracle = JSON.parse(execFileSync('python3',['-I','-c',String.raw`
import contextlib,io,json,sys
result=[]
for code in json.load(sys.stdin):
    stream=io.StringIO()
    name=None
    try:
        with contextlib.redirect_stdout(stream):
            exec(code,{})
    except Exception as error:
        name=type(error).__name__
    result.append({"output":stream.getvalue(),"error":name})
print(json.dumps(result))
`],{input:JSON.stringify(fixtures),encoding:'utf8'}));
let verified=0;
for (const [index,code] of fixtures.entries()) {
  const result=explainCode(code).prediction;
  if (result.status==='unknown') continue;
  assert.equal(result.output,oracle[index].output,code);
  assert.equal(result.status==='error'?result.errorType:null,oracle[index].error,code);
  verified++;
}
for (const code of [
  'print(input())', 'import random\nprint(random.random())',
  'print(sorted([2,1]))', 'print(len == len)',
  'print(any(n >= 10 for n in [3,12,5]))',
  'print(all(n >= 10 for n in [11,12,5]))',
  'print(n for n in [1,2])',
  'print("%s" % 0)', 'while True:\n pass',
  'open("x.txt","w")', 'eval("1+2")',
  'try:\n print(1/0)\nexcept ZeroDivisionError:\n print("ok")',
]) assert.equal(explainCode(code).prediction.status,'unknown',code);
assert.equal(explainCode('if True\n print(1)').prediction.status,'syntax-error');
assert.equal(explainCode('def f(x,x):\n return x\nprint(f(1,2))').prediction.status,'syntax-error');
assert.equal(explainCode('print(1/0)').rows[0].hasError,true);
assert.equal(explainCode(sampleCode).prediction.output,'15\n');
console.log(verified+' output/error predictions matched Python 3.12. Unsupported code remains uncertain.');
