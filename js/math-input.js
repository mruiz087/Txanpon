// MathInput.js - Evaluador aritmético seguro (Shunting-Yard, sin eval) para casillas numéricas
class MathInputEvaluator {
    constructor() {
        this.enabled = false;
        this._bound = false;
        this._observer = null;
        this._errorHintEl = null;
        this._errorTimer = null;
        this._previewEl = null;
        this._previewTarget = null;
    }

    /**
     * Evalúa una expresión aritmética segura (+, -, *, /, paréntesis, signos unarios).
     * Acepta coma o punto decimal. Devuelve un número finito o lanza Error.
     */
    evaluate(rawInput) {
        if (typeof rawInput === 'number') {
            if (!Number.isFinite(rawInput)) throw new Error('Resultado no numérico');
            return rawInput;
        }
        let expr = String(rawInput ?? '').trim();
        if (!expr) throw new Error('Expresión vacía');

        // Permitir prefijo '=' estilo hoja de cálculo y sufijo '€' o '%' opcional
        if (expr.startsWith('=')) expr = expr.slice(1).trim();
        expr = expr.replace(/[€%]/g, '').trim();
        // Normalizar separador decimal español y símbolos tipográficos × / ÷ / −
        expr = expr
            .replace(/,/g, '.')
            .replace(/[×·]/g, '*')
            .replace(/÷/g, '/')
            .replace(/[−–—]/g, '-');

        if (!expr || /[^0-9.+\-*/()\s]/.test(expr)) {
            throw new Error('Caracteres no válidos en la operación');
        }

        const tokens = this._tokenize(expr);
        const rpn = this._toRPN(tokens);
        const result = this._evalRPN(rpn);
        if (!Number.isFinite(result)) {
            throw new Error('Resultado fuera de rango');
        }
        return result;
    }

    hasArithmeticExpression(rawInput) {
        const s = String(rawInput ?? '').trim();
        if (!s) return false;
        if (s.startsWith('=')) return true;
        const normalized = s
            .replace(/,/g, '.')
            .replace(/[×·]/g, '*')
            .replace(/÷/g, '/')
            .replace(/[−–—]/g, '-');
        // Si contiene operadores distintos de un signo inicial único
        const withoutLeadingSign = normalized.replace(/^[+-]\s*/, '');
        return /[+\-*/()]/.test(withoutLeadingSign);
    }

    _tokenize(expr) {
        const tokens = [];
        let i = 0;
        let expectUnary = true;

        while (i < expr.length) {
            const ch = expr[i];
            if (/\s/.test(ch)) {
                i++;
                continue;
            }

            // Números (incluye unarios + / - pegados o separados cuando expectUnary es true)
            if ((ch >= '0' && ch <= '9') || ch === '.') {
                let numStr = '';
                let dotCount = 0;
                while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
                    if (expr[i] === '.') dotCount++;
                    if (dotCount > 1) throw new Error('Número decimal inválido');
                    numStr += expr[i];
                    i++;
                }
                if (numStr === '.') throw new Error('Punto decimal aislado');
                const val = Number(numStr);
                if (!Number.isFinite(val)) throw new Error('Número inválido');
                tokens.push({ type: 'num', value: val });
                expectUnary = false;
                continue;
            }

            if (ch === '(') {
                // Multiplicación implícita ej. 2(3+4) -> 2*(3+4) o )( -> )*(
                if (!expectUnary) {
                    tokens.push({ type: 'op', value: '*' });
                }
                tokens.push({ type: 'lparen' });
                i++;
                expectUnary = true;
                continue;
            }

            if (ch === ')') {
                tokens.push({ type: 'rparen' });
                i++;
                expectUnary = false;
                continue;
            }

            if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
                if (expectUnary) {
                    if (ch === '+') {
                        // Unario '+' ignorado (seguimos esperando operando)
                        i++;
                        continue;
                    }
                    if (ch === '-') {
                        tokens.push({ type: 'op', value: 'u-' });
                        i++;
                        continue;
                    }
                    throw new Error('Operador inesperado');
                }
                tokens.push({ type: 'op', value: ch });
                i++;
                expectUnary = true;
                continue;
            }

            throw new Error(`Token inesperado: ${ch}`);
        }

        if (tokens.length === 0) throw new Error('Expresión vacía');
        return tokens;
    }

    _toRPN(tokens) {
        const output = [];
        const ops = [];
        const prec = { '+': 1, '-': 1, '*': 2, '/': 2, 'u-': 3 };
        const rightAssoc = { 'u-': true };

        for (const tok of tokens) {
            if (tok.type === 'num') {
                output.push(tok);
            } else if (tok.type === 'op') {
                const p1 = prec[tok.value];
                while (ops.length > 0) {
                    const top = ops[ops.length - 1];
                    if (top.type !== 'op') break;
                    const p2 = prec[top.value];
                    if ((rightAssoc[tok.value] && p1 < p2) || (!rightAssoc[tok.value] && p1 <= p2)) {
                        output.push(ops.pop());
                    } else {
                        break;
                    }
                }
                ops.push(tok);
            } else if (tok.type === 'lparen') {
                ops.push(tok);
            } else if (tok.type === 'rparen') {
                let matched = false;
                while (ops.length > 0) {
                    const top = ops.pop();
                    if (top.type === 'lparen') {
                        matched = true;
                        break;
                    }
                    output.push(top);
                }
                if (!matched) throw new Error('Paréntesis desbalanceados');
            }
        }

        while (ops.length > 0) {
            const top = ops.pop();
            if (top.type === 'lparen' || top.type === 'rparen') {
                throw new Error('Paréntesis desbalanceados');
            }
            output.push(top);
        }

        return output;
    }

    _evalRPN(rpn) {
        const stack = [];
        for (const tok of rpn) {
            if (tok.type === 'num') {
                stack.push(tok.value);
                continue;
            }
            if (tok.value === 'u-') {
                if (stack.length < 1) throw new Error('Operando faltante');
                stack.push(-stack.pop());
                continue;
            }
            if (stack.length < 2) throw new Error('Expresión incompleta');
            const b = stack.pop();
            const a = stack.pop();
            if (tok.value === '+') stack.push(a + b);
            else if (tok.value === '-') stack.push(a - b);
            else if (tok.value === '*') stack.push(a * b);
            else if (tok.value === '/') {
                if (b === 0) throw new Error('División por cero');
                stack.push(a / b);
            }
        }
        if (stack.length !== 1) throw new Error('Expresión inválida');
        return stack[0];
    }

    formatForInput(inputEl, rawValue) {
        const stepAttr = inputEl?.dataset?.mathOrigStep || inputEl?.getAttribute?.('step') || '';
        const minAttr = inputEl?.dataset?.mathOrigMin ?? inputEl?.getAttribute?.('min');
        const maxAttr = inputEl?.dataset?.mathOrigMax ?? inputEl?.getAttribute?.('max');

        let val = rawValue;
        if (minAttr !== undefined && minAttr !== null && minAttr !== '') {
            const minNum = Number(minAttr);
            if (Number.isFinite(minNum)) val = Math.max(minNum, val);
        }
        if (maxAttr !== undefined && maxAttr !== null && maxAttr !== '') {
            const maxNum = Number(maxAttr);
            if (Number.isFinite(maxNum)) val = Math.min(maxNum, val);
        }

        let decimals = 2;
        if (stepAttr && stepAttr !== 'any') {
            const dotIdx = stepAttr.indexOf('.');
            decimals = dotIdx >= 0 ? Math.min(4, stepAttr.length - dotIdx - 1) : 0;
        }
        const factor = Math.pow(10, decimals);
        const rounded = Math.round((val + Number.EPSILON) * factor) / factor;
        return Number.isInteger(rounded) && decimals > 0
            ? String(rounded)
            : String(Number(rounded.toFixed(decimals)));
    }

    isManagedInput(el) {
        if (!el || el.tagName !== 'INPUT') return false;
        if (el.disabled || el.readOnly) return false;
        if (el.dataset.noMath === 'true') return false;
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        if (el.dataset.mathOrigType === 'number' || el.dataset.mathEnabled === 'true') return true;
        return type === 'number';
    }

    _syncInputElement(el) {
        if (!el || el.tagName !== 'INPUT') return;
        const rawType = (el.getAttribute('type') || 'text').toLowerCase();
        if (rawType === 'number' && !el.dataset.mathOrigType) {
            el.dataset.mathOrigType = 'number';
            if (el.hasAttribute('step')) el.dataset.mathOrigStep = el.getAttribute('step');
            if (el.hasAttribute('min')) el.dataset.mathOrigMin = el.getAttribute('min');
            if (el.hasAttribute('max')) el.dataset.mathOrigMax = el.getAttribute('max');
            if (el.hasAttribute('inputmode') && el.dataset.mathOrigInputmode === undefined) {
                el.dataset.mathOrigInputmode = el.getAttribute('inputmode');
            }
        }
        if (!this.isManagedInput(el)) return;

        if (this.enabled) {
            if (el.type !== 'text') {
                el.type = 'text';
            }
            // Usar teclado completo en móvil para permitir operadores (+, -, *, /, paréntesis)
            el.setAttribute('inputmode', 'text');
            el.setAttribute('enterkeyhint', 'done');
            el.setAttribute('autocomplete', 'off');
            el.setAttribute('autocorrect', 'off');
            el.setAttribute('spellcheck', 'false');
        } else if (el.dataset.mathOrigType === 'number') {
            if (el.type !== 'number') {
                // Normalizar antes de volver a type="number" por si quedara coma o expresión
                const v = String(el.value ?? '').trim();
                if (v) {
                    try {
                        const evaled = this.evaluate(v);
                        el.value = this.formatForInput(el, evaled);
                    } catch {
                        el.value = v.replace(/,/g, '.');
                    }
                }
                el.type = 'number';
            }
            if (el.dataset.mathOrigInputmode !== undefined) {
                el.setAttribute('inputmode', el.dataset.mathOrigInputmode);
            } else {
                el.removeAttribute('inputmode');
            }
            el.removeAttribute('enterkeyhint');
        }
    }

    refreshAllInputs(root = typeof document !== 'undefined' ? document : null) {
        if (!root) return;
        root.querySelectorAll('input[type="number"], input[data-math-orig-type="number"], input[data-math-enabled="true"]')
            .forEach((el) => this._syncInputElement(el));
    }

    setEnabled(enabled) {
        this.enabled = !!enabled;
        if (!this.enabled) {
            this._hideLivePreview();
        }
        if (typeof document !== 'undefined') {
            this.initGlobalListeners();
            this.refreshAllInputs(document);
        }
    }

    _clearInputError(el) {
        if (!el) return;
        el.classList.remove('ring-2', 'ring-rose-500', 'border-rose-500');
        el.removeAttribute('aria-invalid');
        if (this._errorHintEl) {
            this._errorHintEl.remove();
            this._errorHintEl = null;
        }
    }

    _showInputError(el, msg) {
        if (!el) return;
        el.classList.add('ring-2', 'ring-rose-500', 'border-rose-500');
        el.setAttribute('aria-invalid', 'true');
        if (this._errorHintEl) {
            this._errorHintEl.remove();
            this._errorHintEl = null;
        }
        if (typeof document !== 'undefined' && el.parentElement) {
            const rect = el.getBoundingClientRect();
            const hint = document.createElement('div');
            hint.className = 'fixed z-[110] px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-medium shadow-md pointer-events-none';
            hint.textContent = msg || 'Operación no válida';
            hint.style.top = `${Math.max(8, rect.bottom + 4)}px`;
            hint.style.left = `${Math.max(8, Math.min(window.innerWidth - 200, rect.left))}px`;
            document.body.appendChild(hint);
            this._errorHintEl = hint;
            clearTimeout(this._errorTimer);
            this._errorTimer = setTimeout(() => {
                this._errorHintEl?.remove();
                this._errorHintEl = null;
            }, 2600);
        }
    }

    _hideLivePreview() {
        if (this._previewEl) {
            this._previewEl.remove();
            this._previewEl = null;
        }
        this._previewTarget = null;
    }

    _positionLivePreview(el) {
        if (!this._previewEl || !el || typeof el.getBoundingClientRect !== 'function') return;
        const rect = el.getBoundingClientRect();
        if (!rect.width && !rect.height) {
            this._hideLivePreview();
            return;
        }
        const placeAbove = (window.innerHeight - rect.bottom) < 44 && rect.top > 44;
        const top = placeAbove ? Math.max(8, rect.top - 32) : (rect.bottom + 4);
        const left = Math.max(8, Math.min(window.innerWidth - 180, rect.left));
        this._previewEl.style.top = `${top}px`;
        this._previewEl.style.left = `${left}px`;
    }

    _updateLivePreview(el) {
        if (!this.enabled || !this.isManagedInput(el) || typeof document === 'undefined') {
            this._hideLivePreview();
            return;
        }
        const raw = String(el.value ?? '').trim();
        if (!raw) {
            el.dataset.mathLastValidValue = '';
            this._hideLivePreview();
            return;
        }
        if (!this.hasArithmeticExpression(raw)) {
            try {
                const n = this.evaluate(raw);
                el.dataset.mathLastValidValue = this.formatForInput(el, n);
            } catch { /* esperar a completar entrada */ }
            this._hideLivePreview();
            return;
        }

        if (!this._previewEl) {
            const badge = document.createElement('div');
            badge.setAttribute('aria-live', 'polite');
            document.body.appendChild(badge);
            this._previewEl = badge;
        }
        this._previewTarget = el;

        try {
            const num = this.evaluate(raw);
            const formatted = this.formatForInput(el, num);
            this._previewEl.className = 'fixed z-[105] px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-mono tabular-nums font-semibold shadow-md pointer-events-none';
            this._previewEl.textContent = `= ${formatted}`;
        } catch {
            this._previewEl.className = 'fixed z-[105] px-2.5 py-1 rounded-lg bg-slate-700/95 dark:bg-slate-200/95 text-slate-200 dark:text-slate-700 text-xs font-mono tabular-nums shadow-sm pointer-events-none';
            this._previewEl.textContent = '= …';
        }
        this._positionLivePreview(el);
    }

    evaluateField(el, { emitEvents = true, restoreOnError = false } = {}) {
        if (!this.enabled || !this.isManagedInput(el)) return { changed: false, ok: true };
        const raw = String(el.value ?? '').trim();
        if (!raw) {
            el.dataset.mathLastValidValue = '';
            this._clearInputError(el);
            return { changed: false, ok: true };
        }
        const hadExpr = this.hasArithmeticExpression(raw);
        const hadComma = raw.includes(',');
        if (!hadExpr && !hadComma) {
            el.dataset.mathLastValidValue = el.value;
            this._clearInputError(el);
            return { changed: false, ok: true };
        }

        try {
            const num = this.evaluate(raw);
            const formatted = this.formatForInput(el, num);
            this._clearInputError(el);
            el.dataset.mathLastValidValue = formatted;
            const changed = formatted !== el.value;
            el.value = formatted;
            if (emitEvents && (changed || hadExpr || hadComma)) {
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
            return { changed: changed || hadExpr || hadComma, hadExpr, ok: true, value: Number(formatted) };
        } catch (err) {
            if (restoreOnError) {
                const fallback = el.dataset.mathLastValidValue ?? '';
                if (el.value !== fallback) {
                    el.value = fallback;
                    if (emitEvents) {
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                }
                this._showInputError(el, `${err.message || 'Operación no válida'} (valor restaurado)`);
            } else {
                this._showInputError(el, err.message || 'Operación no válida');
            }
            return { changed: false, hadExpr, ok: false, error: err.message };
        }
    }

    initGlobalListeners() {
        if (this._bound || typeof document === 'undefined') return;
        this._bound = true;

        document.addEventListener('focusin', (e) => {
            if (!this.enabled) return;
            const target = e.target;
            if (!this.isManagedInput(target)) return;
            const raw = String(target.value ?? '').trim();
            if (!raw) {
                target.dataset.mathLastValidValue = '';
            } else if (!this.hasArithmeticExpression(raw)) {
                target.dataset.mathLastValidValue = target.value;
            }
            this._updateLivePreview(target);
        }, true);

        document.addEventListener('keydown', (e) => {
            if (!this.enabled || e.key !== 'Enter') return;
            const target = e.target;
            if (!this.isManagedInput(target)) return;
            const raw = String(target.value ?? '').trim();
            if (!raw) return;
            if (this.hasArithmeticExpression(raw) || raw.includes(',')) {
                e.preventDefault();
                const res = this.evaluateField(target, { emitEvents: true, restoreOnError: false });
                if (res.ok) this._hideLivePreview();
            }
        }, true);

        document.addEventListener('focusout', (e) => {
            if (!this.enabled) return;
            const target = e.target;
            if (!this.isManagedInput(target)) return;
            this._hideLivePreview();
            this.evaluateField(target, { emitEvents: true, restoreOnError: true });
        }, true);

        document.addEventListener('submit', (e) => {
            if (!this.enabled || !e.target?.querySelectorAll) return;
            const inputs = e.target.querySelectorAll('input');
            for (const inp of inputs) {
                if (!this.isManagedInput(inp)) continue;
                const res = this.evaluateField(inp, { emitEvents: true, restoreOnError: false });
                if (!res.ok) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    inp.focus();
                    return;
                }
            }
            this._hideLivePreview();
        }, true);

        document.addEventListener('input', (e) => {
            const target = e.target;
            if (target?.getAttribute?.('aria-invalid') === 'true') {
                this._clearInputError(target);
            }
            if (this.enabled && this.isManagedInput(target)) {
                this._updateLivePreview(target);
            }
        }, true);

        if (typeof window !== 'undefined') {
            const reposition = () => {
                if (this._previewTarget) this._positionLivePreview(this._previewTarget);
            };
            window.addEventListener('scroll', reposition, { capture: true, passive: true });
            window.addEventListener('resize', reposition, { passive: true });
        }

        if (typeof MutationObserver !== 'undefined' && document.body) {
            this._observer = new MutationObserver((mutations) => {
                if (!this.enabled) return;
                for (const m of mutations) {
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        if (node.tagName === 'INPUT') {
                            this._syncInputElement(node);
                        } else if (node.querySelectorAll) {
                            this.refreshAllInputs(node);
                        }
                    }
                }
            });
            this._observer.observe(document.body, { childList: true, subtree: true });
        }
    }
}

if (typeof window !== 'undefined') {
    window.MathInputEvaluator = MathInputEvaluator;
    window.mathInput = new MathInputEvaluator();
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = MathInputEvaluator;
}
