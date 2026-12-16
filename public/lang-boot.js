/* يضبط لغة الصفحة واتجاهها فورًا، ويحمّل قاموس الترجمة الإنجليزية (i18n-en.js) فقط عند اختيار الإنجليزية.
   الزائر العربي لا يحمّل ذلك الملف الكبير. document.write هنا يبقي ترتيب التنفيذ: القاموس قبل app.js. */
(function () {
  var en = false;
  try { en = sessionStorage.getItem('lang') === 'en'; } catch (e) {}
  document.documentElement.lang = en ? 'en' : 'ar';
  document.documentElement.dir = en ? 'ltr' : 'rtl';
  var s = document.currentScript;
  if (en && s) document.write('<script src="' + s.getAttribute('data-src') + '"><\/script>');
})();
