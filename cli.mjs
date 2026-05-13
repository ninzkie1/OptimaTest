import fs from 'node:fs'
import process from 'node:process'
import { analyzeBusinessInput } from './src/lib/decisionEngine.js'

function parseArgs(argv) {
  const args = { file: null, text: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const part = argv[i]
    if (part === '--file' || part === '-f') {
      args.file = argv[i + 1] || null
      i += 1
    } else if (part === '--help' || part === '-h') {
      args.help = true
    } else {
      args.text += `${args.text ? ' ' : ''}${part}`
    }
  }
  return args
}

function readStdinIfPiped() {
  if (process.stdin.isTTY) return ''
  return fs.readFileSync(0, 'utf8')
}

function printHelp() {
  console.log(`Tiny Dashboard CLI

Usage:
  npm run cli -- --file ./data.csv
  npm run cli -- "revenue up 12%, churn down 2%"
  type notes.txt | npm run cli --
`)
}

const args = parseArgs(process.argv.slice(2))
if (args.help) {
  printHelp()
  process.exit(0)
}

let input = ''
if (args.file) {
  input = fs.readFileSync(args.file, 'utf8')
} else {
  input = args.text || readStdinIfPiped()
}

const result = analyzeBusinessInput(input)

console.log('\n=== 3 Insights ===')
result.insights.forEach((item, index) => console.log(`${index + 1}. ${item}`))

console.log('\n=== 2 Risks ===')
result.risks.forEach((item, index) => console.log(`${index + 1}. ${item}`))

console.log('\n=== Recommended Action ===')
console.log(`1. ${result.action}\n`)
