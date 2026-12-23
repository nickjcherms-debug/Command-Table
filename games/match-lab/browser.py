import pathlib,sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch()
 for w in [360,1280]:
  page=b.new_page(viewport={"width":w,"height":800})
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(pathlib.Path(sys.argv[1]).resolve().as_uri())
  for i in range(160):
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   if page.locator('.cover').count():
    assert 'Your hand' not in page.locator('#game').inner_text()
    page.get_by_text('Show my hand').click()
   if page.get_by_text('Play again').count():break
   buttons=page.locator('.grid button')
   assert buttons.count(),errors
   attack=page.locator('.grid button.gold')
   (attack if attack.count() else buttons).first.click()
  assert i<159 and not errors
  print(w,i,page.locator('#game h2').inner_text())
  page.get_by_text('Play again').click()
  assert page.locator('.cover').count()
  page.close()
 b.close()
