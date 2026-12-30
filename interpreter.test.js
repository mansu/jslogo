// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');

global.window = {};
require('./interpreter.js');

function setup() {
    const moves = [];
    const printed = [];
    const turtle = {
        forward: d => moves.push(`fd ${d}`),
        right: d => moves.push(`rt ${d}`),
        left: d => moves.push(`lt ${d}`),
        setPen: down => moves.push(down ? 'pd' : 'pu'),
        setColor: c => moves.push(`color ${c}`),
        reset: () => moves.push('cs'),
    };
    const interpreter = new window.Interpreter(turtle, text => printed.push(text));
    interpreter.delay = 0;
    return { interpreter, moves, printed };
}

const cases = (title, table) => test(title, async t => {
    for (const [code, expected] of table) {
        await t.test(code.replace(/\s+/g, ' '), async () => {
            const { interpreter, moves } = setup();
            await interpreter.run(code);
            assert.strictEqual(moves.join(', '), expected);
        });
    }
});

const prints = (title, table) => test(title, async t => {
    for (const [code, expected] of table) {
        await t.test(code, async () => {
            const { interpreter, printed } = setup();
            await interpreter.run(code);
            assert.strictEqual(printed.join('|'), expected);
        });
    }
});

const fails = (title, table) => test(title, async t => {
    for (const [code, message] of table) {
        await t.test(code, async () => {
            const { interpreter } = setup();
            await assert.rejects(interpreter.run(code), err =>
                err instanceof window.LogoError && message.test(err.message));
        });
    }
});

cases('basic commands', [
    ['FD 10 BK 5 RT 90 LT 45', 'fd 10, fd -5, rt 90, lt 45'],
    ['forward 1 back 1 right 1 left 1', 'fd 1, fd -1, rt 1, lt 1'],
    ['PU PD PENUP PENDOWN CS', 'pu, pd, pu, pd, cs'],
    ['REPEAT 2 [FD 1 REPEAT 2 [RT 5]] FD 9', 'fd 1, rt 5, rt 5, fd 1, rt 5, rt 5, fd 9'],
    ['REPEAT 3 [FD REPCOUNT * 10]', 'fd 10, fd 20, fd 30'],
    ['REPEAT 2 [REPEAT 2 [FD 0] FD REPCOUNT]', 'fd 0, fd 0, fd 1, fd 0, fd 0, fd 2'],
    ['FD 1 ; a comment, with "stuff [\nFD 2', 'fd 1, fd 2'],
    ['SETCOLOR red SETCOLOR "blue', 'color red, color blue'],
]);

cases('negative numbers and decimals', [
    ['FD -10', 'fd -10'],
    ['BK -10', 'fd 10'],
    ['RT -90', 'rt -90'],
    ['FD .5', 'fd 0.5'],
    ['MAKE "X -10 FD :X FD -:X FD - :X', 'fd -10, fd 10, fd 10'],
]);

prints('math expressions', [
    ['PRINT 1 + 2 * 3', '7'],
    ['PRINT (1 + 2) * 3', '9'],
    ['PRINT 10 - 3 - 2', '5'],
    ['PRINT 100 / 10 / 2', '5'],
    ['PRINT 5-3', '2'],
    ['PRINT 5 - -3', '8'],
    ['PRINT 2 * -3', '-6'],
    ['PRINT -(2 + 3)', '-5'],
    ['PRINT -2 + 5', '3'],
    ['PRINT (5 -3)', '2'],
    ['PRINT 0.1 + 0.2', '0.3'],
    ['PRINT 1 + 1 = 2', 'true'],
    ['PRINT 3 <> 3', 'false'],
    ['PRINT 3 >= 3', 'true'],
    ['PRINT 4 <= 3', 'false'],
]);

prints('PRINT', [
    ['PRINT "HELLO', 'HELLO'],
    ['PR [Hello there, turtle!]', 'Hello there, turtle!'],
    ['MAKE "SIDE 40 PRINT :SIDE', '40'],
]);

cases('variables', [
    ['MAKE "SIDE 40 REPEAT 2 [FD :SIDE RT 90]', 'fd 40, rt 90, fd 40, rt 90'],
    ['MAKE "size 50 FD :SIZE', 'fd 50'],
    ['MAKE "X 10 MAKE "X :X + 5 FD :X', 'fd 15'],
    ['MAKE "X 5 REPEAT 3 [FD :X MAKE "X :X * 2]', 'fd 5, fd 10, fd 20'],
    ['MAKE "C "blue SETCOLOR :C', 'color blue'],
    ['MAKE "N 2 REPEAT :N + 1 [FD 1]', 'fd 1, fd 1, fd 1'],
]);

cases('procedures', [
    ['TO SQUARE\n REPEAT 2 [FD 80 RT 90]\nEND', ''],
    ['TO SQUARE\n REPEAT 2 [FD 80 RT 90]\nEND\nSQUARE', 'fd 80, rt 90, fd 80, rt 90'],
    ['TO BOX :W :H FD :W RT :H END BOX 10 20', 'fd 10, rt 20'],
    ['TO BOX :W :H FD :W RT :H END BOX 50 -20', 'fd 50, rt -20'],
    ['TO BOX :W :H FD :W RT :H END BOX 50 - 20 5 * 2', 'fd 30, rt 10'],
    ['MAKE "S 1 TO F :S FD :S END F 9 FD :S', 'fd 9, fd 1'],
    ['TO F MAKE "S 7 END F FD :S', 'fd 7'],
    ['TO DOWN :N IF :N = 0 [STOP] FD :N DOWN :N - 1 END DOWN 3 RT 1', 'fd 3, fd 2, fd 1, rt 1'],
    ['TO F REPEAT 5 [FD 1 IF REPCOUNT = 2 [STOP]] END F RT 1', 'fd 1, fd 1, rt 1'],
]);

cases('conditionals', [
    ['MAKE "X 5 IF :X > 3 [FD 10]', 'fd 10'],
    ['MAKE "X 1 IF :X > 3 [FD 10] RT 1', 'rt 1'],
    ['IFELSE 1 < 2 [FD 10] [BK 10]', 'fd 10'],
    ['IFELSE 1 > 2 [FD 10] [BK 10] RT 1', 'fd -10, rt 1'],
    ['IF "a = "A [FD 1]', 'fd 1'],
]);

cases('older DEF / VAR programs still work', [
    ['DEF SQUARE\n REPEAT 1 [ FD 100 RT 90 ]\nEND\n\nSQUARE', 'fd 100, rt 90'],
    ['VAR X 10 FD :X FD X', 'fd 10, fd 10'],
    ['VAR X 10 VAR Y :X FD :Y', 'fd 10'],
    ['VAR C blue SETCOLOR :C', 'color blue'],
    ['VAR S 50 DEF F FD :S END F VAR S 80 F', 'fd 50, fd 80'],
]);

test('variables and procedures are remembered between runs', async () => {
    const { interpreter, moves } = setup();
    await interpreter.run('MAKE "X 10 TO F FD :X END');
    await interpreter.run('F');
    assert.deepStrictEqual(moves, ['fd 10']);
});

test('an error inside a procedure does not leak its inputs', async () => {
    const { interpreter } = setup();
    await assert.rejects(interpreter.run('TO F :Q OOPS END F 1'));
    await assert.rejects(interpreter.run('FD :Q'), /:Q/);
});

fails('friendly errors', [
    ['FD :NOPE', /:NOPE/],
    ['FROG 10', /FROG/],
    ['FD', /FD needs/],
    ['FD "red', /number/],
    ['10', /what to do with 10/],
    ['MAKE "X 10 FD :X -5', /space after the minus/],
    ['MAKE X 10', /MAKE needs/],
    ['PRINT 1 / 0', /zero/],
    ['REPEAT 4 FD 10', /REPEAT needs/],
    ['REPEAT 4 [FD 10', /\]/],
    ['FD 10 ]', /\]/],
    ['PRINT (1 + 2', /\)/],
    ['IF 5 [FD 1]', /IF needs/],
    ['IFELSE 1 = 1 [FD 1]', /IFELSE needs/],
    ['TO F FD 1', /END/],
    ['TO FD BK 1 END', /already/],
    ['TO BOX :W FD :W END BOX', /BOX needs/],
    ['TO F F END F', /too many times/],
]);
