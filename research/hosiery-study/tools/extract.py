# Extract one foot from MakeHuman's CC0 hm08 mesh and adult morph.
# python3 tools/extract.py base.obj asian-female-young.target > foot-cage.json
import collections,sys,json
v=[];f=[]
for line in open(sys.argv[1]):
 p=line.split()
 if line.startswith('v '):v.append([float(k) for k in p[1:]])
 if line.startswith('f ') and len(p)==5:
  a=[int(k.split('/')[0])-1 for k in p[1:]]
  if max(a)<13380:f.append(a)
for line in open(sys.argv[2]):
 if not line[0].isdigit():continue
 i,*delta=line.split()
 v[int(i)]=[a+float(b) for a,b in zip(v[int(i)],delta)]
# MH +Z forward, Y up. Rotate into the viewer's foot frame.
minY=min(b for a,b,c in v[:13380])
sole={i:(c*10,(b-minY)*10,-a*10) for i,(a,b,c) in enumerate(v[:13380]) if a>0 and b<minY+4.8}
def adj(f):
 links=collections.defaultdict(set)
 for q in f:
  for a,b in zip(q,q[1:]+q[:1]):
   links[a].add(b);links[b].add(a)
 return links
def components(links,ids):
 ids=set(ids)
 out=[]
 while ids:
  group={ids.pop()}
  fringe=list(group)
  for i in fringe:
   for j in links[i]:
    if j in ids:
     ids.remove(j);group.add(j);fringe.append(j)
  out.append(group)
 return sorted(out,key=len,reverse=True)
footfaces=[q for q in f if all(i in sole and sole[i][1]<28 for i in q)]
L=adj(footfaces)
digits=sorted(components(L,[i for i in L if sole[i][0]>15.5+.47*(sole[i][2]+16)]),key=lambda g:sum(sole[i][2] for i in g)/len(g))
def path(a,b):
 p=[[a]];seen={a}
 for seq in p:
  if seq[-1]==b:return seq
  for j in L[seq[-1]]:
   if j not in seen:seen.add(j);p.append(seq+[j])

# Each toenail has four three-valent corners. Walk the short edges and
# extend one more control loop to identify the nail folds.
nails={}
assert len(digits)==5
for t,G in enumerate(digits):
 a,b,c,d=sorted(i for i in G if len(L[i])==3 and sole[i][1]>1.15)
 for k,(left,right) in enumerate(zip(path(a,d),path(b,c))):
  mid=next(iter(L[left]&L[right]))
  for j,i in enumerate([left,mid,right]):nails[i]=(t,k/2-1,j-1)
assert len(nails)==75
# Resolve toe owners by geodesic distance. Preserve a blend region
# behind the webbing rather than slicing through the medial toes.
owner={i:t for t,G in enumerate(digits) for i in G}
queue=list(owner)
for i in queue:
 for j in sorted(L[i]):
  if j not in owner and sole[j][0]>11:
   owner[j]=owner[i];queue.append(j)
ids=sorted(L)
table={k:i for i,k in enumerate(ids)}
P=[]
for i in ids:
 x,y,z=sole[i]
 # Straighten the oblique stance in the source and centre the shin.
 X=(x+.81)*1.265-3.8
 Y=y*1.164+.052
 Z=(z+15.84-.043*max(0,y-7))*1.077
 t=owner.get(i,-1)
 P.append([round(X,4),round(Y,4),round(Z,4),t,*nails.get(i,(-1,0,0))[1:],int(i in nails)])
Q=[[table[i] for i in q] for q in footfaces]
# Add a continuous upper calf so no cut is visible when orbiting.
edges={(a,b) for q in Q for a,b in zip(q,q[1:]+q[:1])}
boundary={a:b for a,b in edges if (b,a) not in edges}
assert len(boundary)==22
ring=[min(boundary)]
while boundary[ring[-1]]!=ring[0]:ring.append(boundary[ring[-1]])
from math import hypot
for h,rx,rz,cx in [(34,6.04,5.41,-.88),(38,5.89,5.34,-.94),(42,5.57,5.2,-.72),(47,5.26,4.96,-.48),(51,5.52,5.23,-.24),(61,6.27,6.14,0),(81,6.25,6.14,0),(155,6.25,6.14,0)]:
 new=[]
 for i in ring:
  x,y,z=P[i][:3]
  x+=.83 if h==34 else -prev
  r=hypot(x,z)
  new.append(len(P));P.append([round(cx+x/r*rx,4),h,round(z/r*rz,4),-1,0,0,0])
 for i in range(len(ring)):Q.append([ring[i],ring[i-1],new[i-1],new[i]])
 ring=new
 prev=cx
print(json.dumps({'points':P,'quads':Q},separators=(',',':')))
