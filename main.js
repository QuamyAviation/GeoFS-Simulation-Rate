// ==UserScript==
// @name         GeoFS Simulation Rate
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  To speed up rate, if when you're in a long flight
// @author       QuamyAviation
// @match        https://www.geo-fs.com/geofs.php?v=
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    let simRate = 1, isOpen = false, lastT = performance.now(), setRate;
    const RATES = new Array(1, 2, 4, 8, 16, 32, 64, 128);
    const R = 6371000;

    function simLoop(now) {
        const dt = Math.min((now - lastT) / 1000, 0.05);
        lastT = now;
        const ac = window.geofs?.aircraft?.instance;
        if (simRate > 1 && ac && !geofs.pause && ac.llaLocation && ac.htr) {
            if (simRate >= 16 && geofs.animation?.values?.haglFeets > 0 && geofs.animation.values.haglFeets < 500) {
                setRate?.(1);
                return requestAnimationFrame(simLoop);
            }
            const extraDt = dt * (simRate - 1), apOn = Boolean(geofs.autopilot?.on);
            if (apOn && simRate >= 16) {
                const ap = geofs.autopilot.values || {};
                if (ac.angularVelocity) ac.angularVelocity = ac.angularVelocity.map((v, i) => v * (i ? 0.15 : 0.25));
                ac.htr[2] *= Math.max(0, 1 - 6 * dt);
                if (!isNaN(ap.altitude)) {
                    const vs = Math.max(-15, Math.min(15, (ap.altitude * 0.3048 - ac.llaLocation[2]) * 0.5));
                    ac.llaLocation[2] += vs * dt * simRate * 0.35;
                    ac.htr[1] += (Math.max(-8, Math.min(8, (vs / 15) * 4)) - ac.htr[1]) * Math.min(1, 5 * dt);
                }
                if (!isNaN(ap.course)) {
                    const err = ((ap.course - ac.htr[0] + 540) % 360) - 180;
                    ac.htr[0] = (ac.htr[0] + Math.max(-25, Math.min(25, err * 1.5)) * dt * Math.min(simRate, 16) * 0.25 + 360) % 360;
                    ac.htr[2] += (Math.max(-18, Math.min(18, err * 0.4)) - ac.htr[2]) * Math.min(1, 4 * dt);
                }
            }
            const hdg = ac.htr[0] * Math.PI / 180, spd = (geofs.animation?.values?.ktas || ac.groundSpeed || 0) * 0.514444 * Math.cos(ac.htr[1] * Math.PI / 180);
            ac.llaLocation[0] += (spd * Math.cos(hdg) * extraDt / R) * 180 / Math.PI;
            ac.llaLocation[1] += (spd * Math.sin(hdg) * extraDt / (R * Math.cos(ac.llaLocation[0] * Math.PI / 180))) * 180 / Math.PI;
            if (!(apOn && simRate >= 16)) ac.llaLocation[2] += (geofs.animation?.values?.climbrate || 0) * 0.00508 * extraDt;
            if (!apOn && ac.angularVelocity) {
                const s = Math.min(simRate - 1, 7) * dt * 57.2958;
                ac.htr[0] = (ac.htr[0] + (ac.angularVelocity[0] || 0) * s) % 360;
                ac.htr[1] += (ac.angularVelocity[1] || 0) * s;
                ac.htr[2] += (ac.angularVelocity[2] || 0) * s;
            }
        }
        requestAnimationFrame(simLoop);
    }
    requestAnimationFrame(simLoop);

    const waitBar = setInterval(() => {
        const bar = document.querySelector('.geofs-ui-bottom');
        if (!bar?.children.length) return;
        clearInterval(waitBar);

        document.head.insertAdjacentHTML('beforeend', `<style>
            #gsr-hud{display:inline-flex;align-items:center;gap:5px;height:100%;padding:0 8px;vertical-align:top}
            #gsr-scr{display:none;align-items:center;gap:4px;max-width:155px;overflow-x:auto;padding:2px 2px 4px;scrollbar-width:thin;scrollbar-color:#ffab40aa #ffffff1a}
            #gsr-scr.open{display:flex}
            #gsr-scr::-webkit-scrollbar{height:4px}
            #gsr-scr::-webkit-scrollbar-thumb{background:#ffab40bf;border-radius:2px}
            .gsr-b{flex:0 0 auto;min-width:34px;height:22px;line-height:22px;padding:0 5px;font-size:11px;font-weight:600;border-radius:4px;cursor:pointer}
        </style>`);

        const box = document.createElement('div');
        box.id = 'gsr-hud';
        box.className = 'geofs-ui-bottom-item';
        box.innerHTML = `<button id="gsr-tog" type="button" class="mdl-button mdl-js-button geofs-f-standard-ui" style="display:inline-flex;align-items:center;gap:3px;min-width:30px;height:26px;padding:0 6px;border-radius:4px"><i id="gsr-ico" class="material-icons" style="font-size:19px;color:#ffffff !important">fast_forward</i><span id="gsr-bdg" style="font-size:11px;font-weight:700;color:#ffab40 !important;display:none"></span></button><div id="gsr-scr"></div>`;

        const replay = [...bar.children].find(el => /replay/i.test(el.textContent) || el.className?.includes('replay'));
        replay ? replay.insertAdjacentElement('afterend', box) : bar.appendChild(box);

        const scr = box.querySelector('#gsr-scr'), ico = box.querySelector('#gsr-ico'), bdg = box.querySelector('#gsr-bdg'), btns = {};
        scr.addEventListener('wheel', e => { e.preventDefault(); scr.scrollLeft += e.deltaY * 0.6; }, { passive: false });

        RATES.forEach(r => {
            const b = Object.assign(document.createElement('button'), { type: 'button', textContent: `${r}x`, className: 'mdl-button mdl-js-button geofs-f-standard-ui gsr-b' });
            b.onclick = e => { e.stopPropagation(); setRate(r); };
            scr.appendChild(b);
            btns[r] = b;
        });

        const update = () => {
            ico.style.setProperty('color', simRate > 1 ? '#ffab40' : '#ffffff', 'important');
            bdg.style.display = (!isOpen && simRate > 1) ? 'inline' : 'none';
            bdg.textContent = `${simRate}x`;
            RATES.forEach(r => {
                const active = r === simRate;
                btns[r].style.setProperty('background-color', active ? '#ffab40' : 'rgba(255,255,255,0.15)', 'important');
                btns[r].style.setProperty('color', active ? '#111827' : '#ffffff', 'important');
            });
            if (isOpen) btns[simRate]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        };

        setRate = r => {
            simRate = r;
            if (geofs.api?.viewer?.clock) geofs.api.viewer.clock.multiplier = r;
            if (geofs.preferences) geofs.preferences.simulationSpeed = r;
            update();
        };

        box.querySelector('#gsr-tog').onclick = e => { e.stopPropagation(); isOpen = !isOpen; scr.classList.toggle('open', isOpen); update(); };
        window.addEventListener('keydown', e => {
            if (!e.altKey) return;
            const i = RATES.indexOf(simRate);
            if ((e.key === '=' || e.key === '+') && i < RATES.length - 1) { e.preventDefault(); setRate(RATES[i + 1]); }
            else if ((e.key === '-' || e.key === '_') && i > 0) { e.preventDefault(); setRate(RATES[i - 1]); }
            else if (e.key >= '1' && e.key <= '8') { e.preventDefault(); setRate(RATES[e.key - 1]); }
        });
        update();
    }, 500);
})();
