// Init script for regression runs (pass as the page's init script before navigation).
// Freezes "now" at 2026-12-13 16:00 Taipei and makes Math.random repeatable, so greetings,
// "資料截至" times and forecasts render the same on every run.
(function () {
  var T = Date.parse('2026-12-13T16:00:00+08:00'), RealDate = Date;
  function FrozenDate() {
    var a = Array.prototype.slice.call(arguments);
    var d = a.length ? new (Function.prototype.bind.apply(RealDate, [null].concat(a)))() : new RealDate(T);
    Object.setPrototypeOf(d, FrozenDate.prototype);
    return this instanceof FrozenDate ? d : d.toString();
  }
  FrozenDate.prototype = Object.create(RealDate.prototype);
  FrozenDate.prototype.constructor = FrozenDate;
  FrozenDate.now = function () { return T; };
  FrozenDate.parse = RealDate.parse; FrozenDate.UTC = RealDate.UTC;
  window.Date = FrozenDate;
  var s = 20261213;
  Math.random = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  // The mock has no realtime server: a socket that never opens keeps the sync status from flipping
  // to an error at a random moment (which adds a 重新整理 button and moves the layout).
  var RealWS = window.WebSocket;
  window.WebSocket = function (url, protocols) {
    if (!/\/fake-supabase\//.test(String(url))) return new RealWS(url, protocols);
    return { url: String(url), readyState: 0, binaryType: 'blob', send: function () {}, close: function () {},
      addEventListener: function () {}, removeEventListener: function () {} };
  };
  ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k, i) { window.WebSocket[k] = i; });
  // Clean storage each run; name-picker runs report as Ken (full edit). Sign-in runs ignore bb6-member.
  try { localStorage.clear(); localStorage.setItem('bb6-member', 'Ken'); } catch (e) {}
})();
