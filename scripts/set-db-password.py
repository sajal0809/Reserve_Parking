"""Updates the password in DATABASE_URL in .env.local without showing it. Run: python3 scripts/set-db-password.py"""
import getpass, re, sys, urllib.parse
p = sys.argv[1] if len(sys.argv) > 1 else ".env.local"
pw = getpass.getpass("New Supabase database password (hidden): ") if len(sys.argv) < 3 else sys.argv[2]
s = open(p).read()
m = re.search(r'^#?DATABASE_URL=(postgres(?:ql)?://[^:]+:)[^\n]*(@[^@\n]+)$', s, re.M)
if not m: sys.exit("Couldn't find a DATABASE_URL line in .env.local")
line = "DATABASE_URL=" + m.group(1) + urllib.parse.quote(pw, safe="") + m.group(2)
s = s[:m.start()] + line + s[m.end():]
open(p, "w").write(s)
print("Saved. Now restart the server: Ctrl + C, then npm run dev")
