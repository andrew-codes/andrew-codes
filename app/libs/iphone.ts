// The pages are prerendered once for every device, so what only an iPhone is
// shown is in the page for all of them, and this attribute on <html> decides
// before the first paint whether it is drawn. Waiting for React to decide would
// move the page after it is already on screen.
const IPHONE = /\biPhone\b/

// Runs in <head>, before anything is drawn.
const markIPhoneScript = `if (${IPHONE}.test(navigator.userAgent)) document.documentElement.setAttribute("data-iphone", "true")`

// React has to set the same attribute: it drops every attribute it does not know
// when it rebuilds a page that something else, such as an extension, has edited.
const iPhoneAttribute = () => (IPHONE.test(navigator.userAgent) ? { "data-iphone": "true" } : {})

const onIPhone = "html[data-iphone] &"

export { iPhoneAttribute, markIPhoneScript, onIPhone }
