// onnxruntime-web 1.21 は package.json の exports に型の場所がないため、共通パッケージの型を使う
declare module 'onnxruntime-web' {
  export * from 'onnxruntime-common'
}
