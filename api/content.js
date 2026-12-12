import runtime from '../.build/content.cjs'

export default {fetch:request=>runtime.handle(request)}
