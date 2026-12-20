const React = require('react');
const { View } = require('react-native');

const WebView = React.forwardRef((props, ref) => React.createElement(View, { ...props, ref, testID: props.testID || 'webview' }));

module.exports = { __esModule: true, WebView, default: WebView };
