// script.js — обновлён: основной источник Google Finance (через CORS-proxy), fallback — exchangerate.host
// Примечание: клиентский парсинг Google Finance ненадёжен; для продакшна — серверный прокси или официальное API.

const API_FALLBACK = "https://api.exchangerate.host";

function $ (id) { return document.getElementById(id); }
function q (sel) { return document.querySelector(sel); }

// Простая утилита для парсинга числа вида "4.5678" или "4,5678"
function parseNumberStr(s){
  if (!s) return null;
  // заменим запятую на точку и удалим пробелы
  const cleaned = s.replace(/\s/g,'').replace(',', '.').replace(/[^\d.-]/g,'');
  const v = parseFloat(cleaned);
  return isNaN(v) ? null : v;
}

// Попытка получить курс с Google Finance.
// pair пример: "EUR-PLN", "USD-PLN", "GBP-PLN"
async function fetchFromGoogleFinance(pair){
  try{
    // URL страницы Google Finance
    const gfUrl = `https://www.google.com/finance/quote/${pair}`;
    // Используем публичный CORS-proxy для обхода ограничения CORS (raw endpoint)
    // ВНИМАНИЕ: публичные прокси имеют лимиты и ненадёжны; для продакшна нужен серверный прокси.
    const proxy = `https://api.allorigins.win/raw?url=${encodeURIComponent(gfUrl)}`;

    const res = await fetch(proxy);
    if(!res.ok) throw new Error('Proxy fetch failed');
    const html = await res.text();

    // Простой парсинг: ищем шаблон числа перед символом валюты PLN / "zł"
    // Например на странице может быть "4.6321 zł" или "4.6321 PLN"
    // Ищем первый матч числа + "zł" или "PLN"
    let m = html.match(/([\d\.,]+\s*(?:zł|PLN))/i);
    if(m && m[1]){
      const numMatch = m[1].match(/[\d\.,]+/);
      const v = parseNumberStr(numMatch ? numMatch[0] : null);
      if (v != null) return { rate: v, source: 'google', raw: m[1] };
    }

    // Альтернативный поиск: класс YMlKec (иногда используется в Google Finance)
    m = html.match(/class="[^"]*YMlKec[^"]*"[^>]*>([^<]+)<\/div>/i);
    if(m && m[1]){
      const v = parseNumberStr(m[1]);
      if (v != null) return { rate: v, source: 'google', raw: m[1] };
    }

    // Если не нашли — вернуть null (попадем на fallback)
    return null;
  }catch(err){
    console.warn('Google fetch/parse error:', err);
    return null;
  }
}

// Fallback: exchangerate.host
async function fetchFromFallback(base, target){
  try{
    const url = `${API_FALLBACK}/latest?base=${encodeURIComponent(base)}&symbols=${encodeURIComponent(target)}`;
    const res = await fetch(url);
    if(!res.ok) throw new Error('Fallback fetch failed');
    const j = await res.json();
    const rate = j.rates?.[target] ?? null;
    return rate != null ? { rate, source: 'fallback', raw: JSON.stringify(j) } : null;
  }catch(err){
    console.warn('Fallback error', err);
    return null;
  }
}

// Универсальная функция получения курса: сначала Google Finance, затем fallback
// base, target — строки, напр. "EUR", "PLN"
async function getRate(base, target){
  const pair = `${base}-${target}`; // соответствует формату Google Finance
  // сначала Google
  const g = await fetchFromGoogleFinance(pair);
  if (g && g.rate != null) return g;
  // затем fallback
  const f = await fetchFromFallback(base, target);
  if (f && f.rate != null) return f;
  throw new Error('No rate available');
}

// Пример использования: обновляем блоки на странице (если они есть)
async function runCompareAndUpdateUI(){
  // проверяем элементы (на страницах walutowych есть нужные id)
  if (!q('#exchangeA') && !q('#currentRate')) return;

  const base = ($('base')?.value || 'EUR').toUpperCase();
  const target = ($('target')?.value || 'PLN').toUpperCase();

  // Попытка получить курс (Google -> fallback)
  try{
    const result = await getRate(base, target);
    const rate = result.rate;
    // Обновляем UI, если элементы присутствуют
    if ($('currentRate')) $('currentRate').textContent = `${rate.toFixed(6)} ${target}/${base}`;
    if ($('exchangeA')) $('exchangeA').textContent = `${result.source === 'google' ? 'Google Finance' : 'Fallback'}: ${rate.toFixed(6)}`;
    // отмечаем источник
    if ($('diff')) $('diff').textContent = `Źródło: ${result.source}`;
  }catch(err){
    console.error('getRate error', err);
    if ($('diff')) $('diff').textContent = 'Błąd pobierania kursu';
  }
}

// Если нужно — экспортируем функцию для ручного вызова в консоли
window.getRate = getRate;
window.runCompareAndUpdateUI = runCompareAndUpdateUI;

// Автоматический периодический запуск (если на странице есть соответствующие элементы)
document.addEventListener('DOMContentLoaded', () => {
  // если это страница walutowa (есть pollInterval и т.д.) — оставляем старую логику polling
  if (q('#pollInterval') && q('#togglePoll')){
    const pollInput = $('pollInterval');
    const toggleBtn = $('togglePoll');
    let pollId = null;
    toggleBtn.addEventListener('click', () => {
      if (pollId) { clearInterval(pollId); pollId = null; toggleBtn.textContent = 'Start'; toggleBtn.classList.remove('btn-gold'); toggleBtn.classList.add('btn-outline-gold'); }
      else {
        const sec = Math.max(5, parseInt(pollInput.value || '15',10));
        runCompareAndUpdateUI(); // immediate
        pollId = setInterval(runCompareAndUpdateUI, sec * 1000);
        toggleBtn.textContent = 'Stop'; toggleBtn.classList.remove('btn-outline-gold'); toggleBtn.classList.add('btn-gold');
      }
    });
    // автозапуск не делаем — пользователь вручную стартует polling (можно убрать условие)
  } else {
    // на страницах, где нет poll контролов, запускаем один раз
    runCompareAndUpdateUI();
  }
});