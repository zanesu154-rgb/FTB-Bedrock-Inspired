from PIL import Image
import numpy as np
a=np.asarray(Image.open('/mnt/user-data/uploads/03693e10-image.jpg').convert('RGB')).astype(int);print(a.shape)
red=(a[...,0]>200)&(a[...,1]<60)&(a[...,2]<60); blue=(a[...,2]>200)&(a[...,0]<60)&(a[...,1]<60)
def boxes(m):
  out=[];m=m.copy();H,W=m.shape
  ys,xs=np.nonzero(m)
  while len(ys):
    y,x=ys[0],xs[0]; x2=x
    while x2+1<W and m[y,x2+1]: x2+=1
    y2=y
    while y2+1<H and m[y2+1,x]: y2+=1
    if x2-x>12 and y2-y>12: out.append((x,y,x2-x+1,y2-y+1))
    m[y:y2+3,max(0,x-3):x2+4]=False; ys,xs=np.nonzero(m)
  return out
R,B=boxes(red),boxes(blue);print(R,B)
def expected(width,rows):
  nxt=0;res=[]
  for r in range(rows):
    b=[r]
    while len(b)<width-1: nxt=(nxt*73+41+r)&255;b.append(nxt)
    b.append(sum(b)&255);res.append(b)
  return res
exp=expected(16,4)
for x,y,w,h in R:
  w=32; x-=1; p=36; row=[]
  for i in range(1,17):
    v=0
    for b in range(8):
      cx=x+p*i+w*((b&1)*.5+.25); cy=y+h*((b>>1)*.25+.125)
      g=a[int(cy)-1:int(cy)+2,int(cx)-2:int(cx)+3].mean()
      v|=(g>128)<<b
    row.append(int(v))
  print((x,y),row,'checksum',sum(row[:-1])&255==row[-1],'match',row in exp)
