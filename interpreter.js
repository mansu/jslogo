// Follows standard (UCBLogo) syntax. DEF and VAR are extra spellings kept so
// that projects saved with earlier versions still run.

// An error whose message is written for the person coding.
class LogoError extends Error { }

// Thrown by STOP to leave the current procedure.
class StopSignal extends Error { }

const COMMANDS = new Set([
    'FD', 'FORWARD', 'BK', 'BACK', 'RT', 'RIGHT', 'LT', 'LEFT',
    'PU', 'PENUP', 'PD', 'PENDOWN', 'CS', 'CLEARSCREEN', 'SETCOLOR',
    'REPEAT', 'REPCOUNT', 'IF', 'IFELSE', 'MAKE', 'PRINT', 'PR',
    'TO', 'END', 'STOP', 'DEF', 'VAR',
]);

const OPERATORS = [
    ['=', '<', '>', '<=', '>=', '<>'],
    ['+', '-'],
    ['*', '/'],
];

const MAX_DEPTH = 500;

class Interpreter {
    constructor(turtle, print = () => { }) {
        this.turtle = turtle;
        this.print = print;
        this.variables = {};
        this.functions = {};
        this.delay = 5; // Milliseconds between commands, for animation
    }

    async run(code) {
        this.depth = 0;
        this.repcount = -1;
        try {
            await this.execute(this.tokenize(code));
        } catch (err) {
            if (!(err instanceof StopSignal)) throw err;
        }
    }

    // Each token is { type, text, spaced }. `spaced` records whether whitespace
    // came before it, which is how Logo tells "5 - 3" from the two inputs "5 -3".
    tokenize(code) {
        const regex = /(\s+|;[^\n]*)|(\d+(?:\.\d*)?|\.\d+)|("[^\s\[\]();"]+"?)|(:[a-zA-Z_]\w*)|([a-zA-Z_]\w*)|(<=|>=|<>|[^\s])/g;
        const types = [null, null, 'number', 'quoted', 'variable', 'word', 'symbol'];
        const tokens = [];
        let spaced = true;
        for (const match of code.matchAll(regex)) {
            if (match[1] !== undefined) {
                spaced = true;
                continue;
            }
            const type = types[match.findIndex((group, i) => i > 0 && group !== undefined)];
            tokens.push({ type, text: match[0], spaced });
            spaced = false;
        }
        return tokens;
    }

    async execute(tokens) {
        const p = { tokens, i: 0 };
        while (p.i < tokens.length) {
            const token = tokens[p.i++];
            if (token.type !== 'word') this.unexpected(token, tokens[p.i]);
            await this.runCommand(token.text.toUpperCase(), p);
            if (this.delay) await new Promise(resolve => setTimeout(resolve, this.delay));
        }
    }

    async runCommand(name, p) {
        switch (name) {
            case 'FD': case 'FORWARD':
                this.turtle.forward(this.numberInput(p, name));
                break;
            case 'BK': case 'BACK':
                this.turtle.forward(-this.numberInput(p, name));
                break;
            case 'RT': case 'RIGHT':
                this.turtle.right(this.numberInput(p, name));
                break;
            case 'LT': case 'LEFT':
                this.turtle.left(this.numberInput(p, name));
                break;
            case 'PU': case 'PENUP':
                this.turtle.setPen(false);
                break;
            case 'PD': case 'PENDOWN':
                this.turtle.setPen(true);
                break;
            case 'CS': case 'CLEARSCREEN':
                this.turtle.reset();
                break;
            case 'SETCOLOR':
                this.setColor(this.wordOrExpression(p, name));
                break;
            case 'PRINT': case 'PR':
                this.print(this.isSymbol(p.tokens[p.i], '[')
                    ? this.listText(this.block(p, name))
                    : this.format(this.expression(p, name)));
                break;
            case 'MAKE': {
                const target = p.tokens[p.i++];
                if (!target || target.type !== 'quoted') {
                    throw new LogoError('MAKE needs a name that starts with a quote, like MAKE "SIZE 50');
                }
                this.variables[this.unquote(target).toUpperCase()] = this.expression(p, name);
                break;
            }
            case 'VAR': {
                const target = p.tokens[p.i++];
                if (!target || !['word', 'quoted'].includes(target.type)) {
                    throw new LogoError('VAR needs a name, like VAR SIZE 50');
                }
                this.variables[this.unquote(target).toUpperCase()] = this.wordOrExpression(p, name);
                break;
            }
            case 'REPEAT': {
                const count = this.numberInput(p, name);
                const body = this.block(p, name);
                const outer = this.repcount;
                try {
                    for (let r = 1; r <= Math.floor(count); r++) {
                        this.repcount = r;
                        await this.execute(body);
                    }
                } finally {
                    this.repcount = outer;
                }
                break;
            }
            case 'IF': case 'IFELSE': {
                const test = this.condition(p, name);
                const yes = this.block(p, name);
                // Standard Logo also lets IF take a second list
                const no = name === 'IFELSE' || this.isSymbol(p.tokens[p.i], '[')
                    ? this.block(p, name) : [];
                await this.execute(test ? yes : no);
                break;
            }
            case 'TO': case 'DEF':
                this.define(p, name);
                break;
            case 'STOP':
                throw new StopSignal();
            case 'END':
                throw new LogoError('I found END without a TO before it');
            case 'REPCOUNT':
                throw new LogoError("I don't know what to do with REPCOUNT. Try FD REPCOUNT");
            default:
                await this.callFunction(name, p);
        }
    }

    // TO NAME :INPUT1 :INPUT2 ... END
    define(p, command) {
        const target = p.tokens[p.i++];
        if (!target || target.type !== 'word') {
            throw new LogoError(`${command} needs a name, like ${command} SQUARE`);
        }
        const name = target.text.toUpperCase();
        if (COMMANDS.has(name)) {
            throw new LogoError(`${name} is already a Logo command. Pick another name`);
        }

        const params = [];
        while (p.tokens[p.i]?.type === 'variable') {
            params.push(p.tokens[p.i++].text.slice(1).toUpperCase());
        }

        const start = p.i;
        let brackets = 0;
        let depth = 1;
        for (; p.i < p.tokens.length; p.i++) {
            const token = p.tokens[p.i];
            if (this.isSymbol(token, '[')) brackets++;
            else if (this.isSymbol(token, ']')) brackets--;
            else if (token.type === 'word' && brackets === 0) {
                const word = token.text.toUpperCase();
                if (word === 'TO' || word === 'DEF') depth++;
                if (word === 'END' && --depth === 0) break;
            }
        }
        if (depth > 0) throw new LogoError(`${command} ${name} needs an END (and matching [ ] brackets)`);
        this.functions[name] = { params, body: p.tokens.slice(start, p.i) };
        p.i++; // skip END
    }

    async callFunction(name, p) {
        const fn = this.functions[name];
        if (!fn) throw new LogoError(`I don't know how to ${name}`);

        const inputs = fn.params.map(() => this.expression(p, name));

        if (this.depth >= MAX_DEPTH) {
            throw new LogoError(`${name} called itself too many times. Use IF and STOP to finish`);
        }

        // Inputs belong to this call only, so put back any outer values afterwards
        const outer = fn.params.map(param => this.variables[param]);
        fn.params.forEach((param, i) => { this.variables[param] = inputs[i]; });
        this.depth++;
        try {
            await this.execute(fn.body);
        } catch (err) {
            if (!(err instanceof StopSignal)) throw err;
        } finally {
            this.depth--;
            fn.params.forEach((param, i) => {
                if (outer[i] === undefined) delete this.variables[param];
                else this.variables[param] = outer[i];
            });
        }
    }

    // --- Reading inputs ---

    numberInput(p, command) {
        return this.toNumber(this.expression(p, command), command);
    }

    condition(p, command) {
        const value = this.expression(p, command);
        if (typeof value === 'boolean') return value;
        if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true';
        throw new LogoError(`${command} needs a question, like ${command} :X > 3`);
    }

    // SETCOLOR red and VAR C red accept a word without its quote
    wordOrExpression(p, command) {
        const token = p.tokens[p.i];
        const plainWord = token?.type === 'word'
            && !COMMANDS.has(token.text.toUpperCase())
            && this.variables[token.text.toUpperCase()] === undefined;
        if (!plainWord) return this.expression(p, command);
        p.i++;
        return token.text;
    }

    // Standard Logo spacing rule: "50 -20" is two values, while "50 - 20" is one.
    expression(p, command, level = 0) {
        if (level === OPERATORS.length) return this.operand(p, command);

        let left = this.expression(p, command, level + 1);
        while (this.isOperator(p, level)) {
            const op = p.tokens[p.i++].text;
            const right = this.expression(p, op, level + 1);
            left = this.calculate(op, left, right);
        }
        return left;
    }

    isOperator(p, level) {
        const token = p.tokens[p.i];
        if (token?.type !== 'symbol' || !OPERATORS[level].includes(token.text)) return false;
        // Inside ( ) there is only one value, so "(5 -3)" can only be subtraction
        return p.parens > 0 || !this.isNegativeSign(token, p.tokens[p.i + 1]);
    }

    isNegativeSign(token, next) {
        return this.isSymbol(token, '-') && token.spaced && next !== undefined && !next.spaced;
    }

    operand(p, command) {
        const token = p.tokens[p.i++];
        if (!token) throw new LogoError(`${command} needs a value after it`);

        switch (token.type) {
            case 'number':
                return parseFloat(token.text);
            case 'quoted':
                return this.unquote(token);
            case 'variable':
                return this.lookUp(token.text.slice(1));
            case 'word': {
                const name = token.text.toUpperCase();
                if (name === 'REPCOUNT') return this.repcount;
                if (this.variables[name] !== undefined) return this.variables[name];
                throw new LogoError(`${command} needs a value, but I found ${token.text}`);
            }
        }
        if (token.text === '-') return -this.toNumber(this.operand(p, '-'), '-');
        if (token.text === '(') {
            p.parens = (p.parens || 0) + 1;
            const value = this.expression(p, '(');
            p.parens--;
            if (!this.isSymbol(p.tokens[p.i++], ')')) throw new LogoError('I am missing a closing )');
            return value;
        }
        throw new LogoError(`${command} needs a value, but I found ${token.text}`);
    }

    // Reads [ ... ] and returns the tokens inside
    block(p, command) {
        if (!this.isSymbol(p.tokens[p.i], '[')) {
            const example = {
                REPEAT: 'REPEAT 4 [FD 50 RT 90]',
                IF: 'IF :X > 3 [FD 50]',
                IFELSE: 'IFELSE :X > 3 [FD 50] [BK 50]',
            }[command];
            throw new LogoError(`${command} needs commands inside [ ], like ${example}`);
        }
        const start = ++p.i;
        let depth = 1;
        for (; p.i < p.tokens.length; p.i++) {
            if (this.isSymbol(p.tokens[p.i], '[')) depth++;
            else if (this.isSymbol(p.tokens[p.i], ']') && --depth === 0) {
                return p.tokens.slice(start, p.i++);
            }
        }
        throw new LogoError(`${command} is missing a closing ]`);
    }

    // --- Values ---

    calculate(op, left, right) {
        if (op === '=') return this.isEqual(left, right);
        if (op === '<>') return !this.isEqual(left, right);

        const a = this.toNumber(left, op);
        const b = this.toNumber(right, op);
        switch (op) {
            case '+': return a + b;
            case '-': return a - b;
            case '*': return a * b;
            case '/':
                if (b === 0) throw new LogoError("I can't divide by zero");
                return a / b;
            case '<': return a < b;
            case '>': return a > b;
            case '<=': return a <= b;
            case '>=': return a >= b;
        }
    }

    isEqual(a, b) {
        if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
        return String(a).toLowerCase() === String(b).toLowerCase();
    }

    toNumber(value, command) {
        const number = typeof value === 'boolean' ? NaN : Number(value);
        if (Number.isNaN(number)) {
            throw new LogoError(`${command} needs a number, but I found ${value}`);
        }
        return number;
    }

    lookUp(name) {
        const value = this.variables[name.toUpperCase()];
        if (value === undefined) {
            throw new LogoError(`:${name} has no value yet. Try MAKE "${name} 50 first`);
        }
        return value;
    }

    setColor(value) {
        const color = String(value);
        if (typeof CSS !== 'undefined' && !CSS.supports('color', color)) {
            throw new LogoError(`I don't know the color ${color}`);
        }
        this.turtle.setColor(color);
    }

    // Rounds away floating point noise, so 0.1 + 0.2 prints 0.3
    format(value) {
        return String(typeof value === 'number' ? Number(value.toPrecision(12)) : value);
    }

    listText(tokens) {
        return tokens.map((t, i) => (i > 0 && t.spaced ? ' ' : '') + t.text).join('');
    }

    unquote(token) {
        return token.text.replace(/^"|"$/g, '');
    }

    isSymbol(token, text) {
        return token?.type === 'symbol' && token.text === text;
    }

    unexpected(token, next) {
        if (token.text === ']') throw new LogoError('I found a ] without a [ before it');
        if (this.isNegativeSign(token, next)) {
            throw new LogoError(`I don't know what to do with -${next.text}. To subtract, put a space after the minus`);
        }
        throw new LogoError(`I don't know what to do with ${token.text}`);
    }
}

window.Interpreter = Interpreter;
window.LogoError = LogoError;
