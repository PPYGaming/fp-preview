/* Molang: a small expression engine good enough for resource-pack animations.
 * Supports numbers, strings, dotted variables (variable.x, query.attack_time, c.is_first_person),
 * math functions, arithmetic, comparison, logic, ternary, and ';' separated statements with '='.
 * Unknown variables evaluate to 0, like Molang. */
(function () {
  const FPP = (window.FPP = window.FPP || {});

  const OPS = ['&&', '||', '==', '!=', '<=', '>=', '<', '>', '+', '-', '*', '/', '%', '!', '?', ':', '(', ')', ',', '=', ';'];

  function tokenize(src) {
    const t = [];
    let i = 0;
    const s = String(src == null ? '' : src);
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
      // number
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) {
        let j = i, seenDot = false;
        while (j < s.length) {
          const d = s[j];
          if (/[0-9]/.test(d)) { j++; continue; }
          if (d === '.' && !seenDot) { seenDot = true; j++; continue; }
          if ((d === 'e' || d === 'E') && /[0-9+\-]/.test(s[j + 1] || '')) {
            j += 2;
            while (/[0-9]/.test(s[j] || '')) j++;
            continue;
          }
          break;
        }
        let num = s.slice(i, j);
        if (/[fF]$/.test(s[j] || '')) { num += s[j]; j++; }
        t.push({ k: 'num', v: parseFloat(num) });
        i = j;
        continue;
      }
      // string
      if (c === '"' || c === "'") {
        let j = i + 1, out = '';
        while (j < s.length && s[j] !== c) { out += s[j]; j++; }
        t.push({ k: 'str', v: out });
        i = j + 1;
        continue;
      }
      // identifier (letters, digits, _, .)
      if (/[A-Za-z_]/.test(c)) {
        let j = i;
        while (j < s.length && /[A-Za-z0-9_.]/.test(s[j])) j++;
        t.push({ k: 'id', v: s.slice(i, j) });
        i = j;
        continue;
      }
      // operators (longest first)
      let matched = null;
      for (const op of OPS) {
        if (s.startsWith(op, i)) { matched = op; break; }
      }
      if (matched) { t.push({ k: 'op', v: matched }); i += matched.length; continue; }
      // unknown char: skip
      i++;
    }
    return t;
  }

  function Parser(tokens) {
    this.t = tokens;
    this.i = 0;
  }
  Parser.prototype.peek = function () { return this.t[this.i]; };
  Parser.prototype.next = function () { return this.t[this.i++]; };
  Parser.prototype.isOp = function (v) {
    const p = this.peek();
    return p && p.k === 'op' && p.v === v;
  };
  Parser.prototype.eat = function (v) {
    if (this.isOp(v)) { this.i++; return true; }
    return false;
  };

  // expression precedence chain
  Parser.prototype.program = function () {
    const stmts = [];
    while (this.i < this.t.length) {
      if (this.eat(';')) continue;
      stmts.push(this.assign());
      if (!this.eat(';') && this.i < this.t.length) {
        // tolerate junk: skip one token
        this.i++;
      }
    }
    return { type: 'program', body: stmts };
  };

  Parser.prototype.assign = function () {
    const start = this.i;
    const p = this.peek();
    if (p && p.k === 'id') {
      // look ahead for '='
      const save = this.i;
      this.i++;
      if (this.isOp('=')) {
        this.i++;
        const val = this.assign();
        return { type: 'assign', name: p.v, value: val };
      }
      this.i = save;
    }
    return this.ternary();
  };

  Parser.prototype.ternary = function () {
    const cond = this.or();
    if (this.eat('?')) {
      const a = this.ternary();
      if (this.eat(':')) {
        const b = this.ternary();
        return { type: 'cond', cond, a, b };
      }
      return { type: 'cond', cond, a, b: { type: 'num', v: 0 } };
    }
    return cond;
  };

  Parser.prototype.or = function () {
    let left = this.and();
    while (this.isOp('||')) { this.i++; left = { type: 'bin', op: '||', l: left, r: this.and() }; }
    return left;
  };
  Parser.prototype.and = function () {
    let left = this.eq();
    while (this.isOp('&&')) { this.i++; left = { type: 'bin', op: '&&', l: left, r: this.eq() }; }
    return left;
  };
  Parser.prototype.eq = function () {
    let left = this.rel();
    for (;;) {
      if (this.isOp('==') || this.isOp('!=')) { const op = this.next().v; left = { type: 'bin', op, l: left, r: this.rel() }; }
      else break;
    }
    return left;
  };
  Parser.prototype.rel = function () {
    let left = this.add();
    for (;;) {
      if (this.isOp('<') || this.isOp('>') || this.isOp('<=') || this.isOp('>=')) {
        const op = this.next().v; left = { type: 'bin', op, l: left, r: this.add() };
      } else break;
    }
    return left;
  };
  Parser.prototype.add = function () {
    let left = this.mul();
    for (;;) {
      if (this.isOp('+') || this.isOp('-')) { const op = this.next().v; left = { type: 'bin', op, l: left, r: this.mul() }; }
      else break;
    }
    return left;
  };
  Parser.prototype.mul = function () {
    let left = this.unary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/') || this.isOp('%')) { const op = this.next().v; left = { type: 'bin', op, l: left, r: this.unary() }; }
      else break;
    }
    return left;
  };
  Parser.prototype.unary = function () {
    if (this.eat('-')) return { type: 'neg', v: this.unary() };
    if (this.eat('+')) return this.unary();
    if (this.eat('!')) return { type: 'not', v: this.unary() };
    return this.postfix();
  };
  Parser.prototype.postfix = function () {
    const p = this.peek();
    if (!p) return { type: 'num', v: 0 };
    if (p.k === 'num') { this.i++; return { type: 'num', v: p.v }; }
    if (p.k === 'str') { this.i++; return { type: 'str', v: p.v }; }
    if (p.k === 'op' && p.v === '(') {
      this.i++;
      const e = this.ternary();
      this.eat(')');
      return e;
    }
    if (p.k === 'id') {
      this.i++;
      if (this.isOp('(')) {
        this.i++;
        const args = [];
        if (!this.isOp(')')) {
          for (;;) {
            args.push(this.ternary());
            if (!this.eat(',')) break;
          }
        }
        this.eat(')');
        return { type: 'call', name: p.v, args };
      }
      return { type: 'var', name: p.v };
    }
    this.i++;
    return { type: 'num', v: 0 };
  };

  function parse(src) {
    try {
      const p = new Parser(tokenize(src));
      return p.program();
    } catch (e) {
      return { type: 'program', body: [{ type: 'num', v: 0 }] };
    }
  }

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') { const f = parseFloat(v); return isFinite(f) ? f : 0; }
    return 0;
  }

  const MATH = {
    abs: Math.abs, ceil: Math.ceil, floor: Math.floor, round: Math.round,
    trunc: Math.trunc, sign: Math.sign,
    sqrt: Math.sqrt, pow: Math.pow, exp: Math.exp,
    log: function (x) { return Math.log(x); },
    sin: function (x) { return Math.sin(x * Math.PI / 180); },
    cos: function (x) { return Math.cos(x * Math.PI / 180); },
    tan: function (x) { return Math.tan(x * Math.PI / 180); },
    asin: function (x) { return Math.asin(x) * 180 / Math.PI; },
    acos: function (x) { return Math.acos(x) * 180 / Math.PI; },
    atan: function (x) { return Math.atan(x) * 180 / Math.PI; },
    atan2: function (y, x) { return Math.atan2(y, x) * 180 / Math.PI; },
    clamp: function (v, lo, hi) { return Math.min(Math.max(num(v), num(lo)), num(hi)); },
    lerp: function (a, b, t) { return num(a) + (num(b) - num(a)) * num(t); },
    lerprotate: function (a, b, t) { return num(a) + (num(b) - num(a)) * num(t); },
    min: function () { return Math.min.apply(null, Array.prototype.map.call(arguments, num)); },
    max: function () { return Math.max.apply(null, Array.prototype.map.call(arguments, num)); },
    random: function (a, b) { const lo = num(a), hi = num(b); return lo + Math.random() * (hi - lo); },
    mod: function (a, b) { return num(a) % num(b); },
    round_to: function (v, step) { const s = num(step) || 1; return Math.round(num(v) / s) * s; },
    hermite_blend: function (t) { const x = num(t); return x * x * (3 - 2 * x); },
    die_roll: function (a) { return num(a); },
    die_roll_integer: function (a) { return Math.round(num(a)); },
    pi: function () { return Math.PI; }
  };

  function evalNode(node, ctx) {
    switch (node.type) {
      case 'num': return node.v;
      case 'str': return node.v;
      case 'neg': return -num(evalNode(node.v, ctx));
      case 'not': return num(evalNode(node.v, ctx)) ? 0 : 1;
      case 'var': return ctx.get(node.name);
      case 'call': {
        const args = node.args.map(function (a) { return evalNode(a, ctx); });
        return ctx.call(node.name, args);
      }
      case 'assign': {
        const v = evalNode(node.value, ctx);
        ctx.set(node.name, v);
        return v;
      }
      case 'cond': return num(evalNode(node.cond, ctx)) ? evalNode(node.a, ctx) : evalNode(node.b, ctx);
      case 'bin': {
        const op = node.op;
        if (op === '&&') return (num(evalNode(node.l, ctx)) && num(evalNode(node.r, ctx))) ? 1 : 0;
        if (op === '||') return (num(evalNode(node.l, ctx)) || num(evalNode(node.r, ctx))) ? 1 : 0;
        const l = evalNode(node.l, ctx), r = evalNode(node.r, ctx);
        switch (op) {
          case '+': return num(l) + num(r);
          case '-': return num(l) - num(r);
          case '*': return num(l) * num(r);
          case '/': return num(r) === 0 ? 0 : num(l) / num(r);
          case '%': return num(r) === 0 ? 0 : num(l) % num(r);
          case '==': return num(l) === num(r) ? 1 : 0;
          case '!=': return num(l) !== num(r) ? 1 : 0;
          case '<': return num(l) < num(r) ? 1 : 0;
          case '>': return num(l) > num(r) ? 1 : 0;
          case '<=': return num(l) <= num(r) ? 1 : 0;
          case '>=': return num(l) >= num(r) ? 1 : 0;
        }
        return 0;
      }
      case 'program': {
        let last = 0;
        for (const s of node.body) last = evalNode(s, ctx);
        return last;
      }
      default: return 0;
    }
  }

  function Context(vars) {
    this.vars = vars || {};
  }
  Context.prototype.get = function (name) {
    const n = name.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(this.vars, n)) return this.vars[n];
    // tolerate query./q. and variable./v. and context./c. prefixes
    const short = n.replace(/^(variable|query|context|temp|v|q|c|t)\./, '');
    if (Object.prototype.hasOwnProperty.call(this.vars, short)) return this.vars[short];
    return 0;
  };
  Context.prototype.set = function (name, v) {
    this.vars[name.toLowerCase()] = v;
  };
  Context.prototype.call = function (name, args) {
    const n = name.toLowerCase();
    if (n.indexOf('math.') === 0) {
      const fn = MATH[n.slice(5)];
      if (fn) return fn.apply(null, args);
      return 0;
    }
    if (n === 'query.get_equipped_item_name' || n === 'query.item_is_charged') return 0;
    return 0;
  };

  const cache = new Map();
  function compile(src) {
    const key = String(src);
    if (cache.has(key)) return cache.get(key);
    const ast = parse(key);
    const fn = function (ctx) { return evalNode(ast, ctx); };
    cache.set(key, fn);
    return fn;
  }

  function evaluate(src, ctx) {
    if (typeof src === 'number') return src;
    if (typeof src === 'boolean') return src ? 1 : 0;
    if (src == null) return 0;
    return compile(src)(ctx);
  }

  FPP.Molang = { compile, evaluate, Context, num, tokenize };
})();
