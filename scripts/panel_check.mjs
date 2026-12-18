// panel_check - the measurable rules of the panels of a page (skill app-sneat-glass §5c), spread into RULES of
// sneat_glass_check.mjs and run with them on every page, at every screen of the check.
//
// (v136, the user 17/12 through an app repo: panels laid out for the best fit - no long thin row leaving the frame half empty,
// no short panel beside a tall one leaving one side empty, pair two panels only when their content is about equal, nothing in a
// panel overlapping or cut off; the same rule for dashboards and for the content of every app)
//
// A panel = a .card of the page's content that sits in no other card, no dialog, no row of figure cards (.kpi-grid, or the report
// kit's row [data-rp-visual="cards"] of app-report: v138, Dashboard 17/12) and no
// gallery of like tiles ([data-tiles]). The frame's page card (.page-card: a list's toolbar, rows and pager) is no panel, and a
// card standing in its body still is one (Purchase 17/12: a paged list read as a panel whose fields reached 61 %). Its natural height = the height its content needs, a list that scrolls inside counted
// at its box.

const PANELS = `const panels = [...document.querySelectorAll('#page .card')].filter(c => c.getClientRects().length && !c.matches('.page-card')
        && !c.parentElement.closest('.card:not(.page-card), dialog, .modal, .kpi-grid, [data-rp-visual="cards"], [data-tiles], .page-toolbar, #page-bar, .dropdown-menu')
        && c.getBoundingClientRect().width >= 240);
      const nameOf = c => ((c.querySelector('.card-title, h5, h6') || c.querySelector('.card-header'))?.textContent.trim() || c.id || 'a panel').slice(0, 40);
      const flow = e => [...e.children].filter(k => { const s = getComputedStyle(k); return k.getClientRects().length && s.position !== 'absolute' && s.position !== 'fixed'; });
      const nat = e => {
        const s = getComputedStyle(e), r = e.getBoundingClientRect(), kids = flow(e);
        if (!kids.length || /auto|scroll/.test(s.overflowY)) return r.height;
        let bottom = parseFloat(s.paddingTop) + parseFloat(s.borderTopWidth);
        // (v140) a child that grows or reaches the inner bottom (height: 100% in a stretched cell) is read through, as the frame's
        // util/rowbalance.ts does (shell 1.75.1): the frame and the check read one height
        const inner = r.bottom - parseFloat(s.paddingBottom) - parseFloat(s.borderBottomWidth);
        for (const k of kids) {
          const ks = getComputedStyle(k), kr = k.getBoundingClientRect();
          const end = parseFloat(ks.flexGrow) > 0 || kr.bottom >= inner - 1 ? kr.top - r.top + nat(k) : kr.bottom - r.top;
          bottom = Math.max(bottom, end + (parseFloat(ks.marginBottom) || 0));
        }
        return bottom + parseFloat(s.paddingBottom) + parseFloat(s.borderBottomWidth);
      };
      const beside = (a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
        return Math.abs(x.top - y.top) <= 4 && (x.right <= y.left + 1 || y.right <= x.left + 1); };`;

export const PANEL_RULES = [
  {
    id: 'panel-pair',
    rule: '(v136) two panels share a row only when their content is about equal: their natural heights differ by at most 15 % of the taller - otherwise each stands alone on its row (a .panel-grid of the frame, shell 1.73.0, decides it)',
    check: `(() => {
      ${PANELS}
      const bad = [];
      for (let i = 0; i < panels.length; i++) for (let j = i + 1; j < panels.length; j++) {
        if (!beside(panels[i], panels[j])) continue;
        const a = nat(panels[i]), b = nat(panels[j]);
        if (Math.min(a, b) < Math.max(a, b) * .85) bad.push(nameOf(panels[i]) + ' (' + Math.round(a) + ' px) beside ' + nameOf(panels[j]) + ' (' + Math.round(b) + ' px)');
      }
      return bad.length ? 'panels of unequal content share a row, one side stands empty: ' + bad.slice(0, 3).join('; ') : true;
    })()`,
  },
  {
    id: 'panel-table-alone',
    rule: '(v136) a table that needs more than half the room stands alone on its row, the full width: a panel sharing its row never holds a table squeezed into scrolling sideways (a narrow table that fits may share, as app-report rp-table-slack pairs them)',
    check: `(() => {
      ${PANELS}
      const squeezed = c => [...c.querySelectorAll('table')].some(t => { const f = t.parentElement; return t.getClientRects().length && f && f.scrollWidth > f.clientWidth + 1; });
      const bad = panels.filter(c => squeezed(c) && panels.some(o => o !== c && beside(c, o)));
      return bad.length ? 'a table scrolls sideways in a panel that shares its row: ' + bad.slice(0, 3).map(nameOf).join('; ') : true;
    })()`,
  },
  {
    id: 'panel-fill',
    rule: '(v136) a panel alone on its row spreads its fields over its width (a .form-grid of auto-fit columns): its fields reach at least two thirds of the panel, never one thin column with the rest empty',
    check: `(() => {
      ${PANELS}
      const bad = [];
      for (const c of panels) {
        if (panels.some(o => o !== c && beside(c, o))) continue;
        const fields = [...c.querySelectorAll('input, select, textarea')].filter(f => f.getClientRects().length
          && !/^(hidden|checkbox|radio)$/.test(f.type) && !f.closest('table, .dropdown-menu, .page-toolbar'));
        if (fields.length < 2) continue;
        const r = c.getBoundingClientRect(), s = getComputedStyle(c);
        const left = r.left + parseFloat(s.paddingLeft), width = r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        const reach = Math.max(...fields.map(f => f.getBoundingClientRect().right)) - left;
        if (reach < width * 2 / 3) bad.push(nameOf(c) + ' (fields reach ' + Math.round(100 * reach / width) + ' %)');
      }
      return bad.length ? 'a panel leaves a third of its width empty: ' + bad.slice(0, 3).join('; ') : true;
    })()`,
  },
  {
    id: 'panel-clip',
    rule: '(v136) nothing in a panel is cut off or overlaps: no value hidden behind an ellipsis or a clipped box, no field whose value runs past it, no two fields of a form drawn over each other (a table keeps its own rules)',
    check: `(() => {
      ${PANELS}
      const skip = 'table, .table-responsive, .table-window, .panel-scroll, .dropdown-menu, .page-toolbar, [data-clip-ok]';
      const bad = [];
      for (const c of panels) {
        for (const e of c.querySelectorAll('*')) {
          if (bad.length > 4) break;
          if (!e.getClientRects().length || e.closest(skip)) continue;
          if (e.matches('input:not([type]), input[type=text], input[type=number], input[type=email], input[type=tel], input[type=search]')) {
            if (e.value && e.scrollWidth > e.clientWidth + 1) bad.push('the value of a field runs past it in ' + nameOf(c) + ': ' + e.value.slice(0, 30));
            continue;
          }
          const s = getComputedStyle(e);
          const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
          if (own && e.scrollWidth > e.clientWidth + 1 && (s.textOverflow === 'ellipsis' || /hidden|clip/.test(s.overflowX)))
            bad.push('words cut off in ' + nameOf(c) + ': ' + e.textContent.trim().slice(0, 30));
        }
        for (const g of c.querySelectorAll('.form-grid, .row')) {
          if (g.closest(skip)) continue;
          const kids = [...g.children].filter(k => k.getClientRects().length).map(k => k.getBoundingClientRect());
          for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
            const a = kids[i], b = kids[j];
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) {
              bad.push('two fields drawn over each other in ' + nameOf(c)); i = kids.length; break;
            }
          }
        }
      }
      return bad.length ? bad.slice(0, 3).join('; ') : true;
    })()`,
  },
];
