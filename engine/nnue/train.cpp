// SimpleFish's CPU trainer. C++20, optional OpenMP. Data and checkpoint
// formats are little endian. Only the independently quantized network is
// needed at runtime. See README.md for training and replay instructions.
#include <algorithm>
#include <array>
#include <bit>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <random>
#include <stdexcept>
#include <string>
#include <vector>
#ifdef _OPENMP
#include <omp.h>
#else
int omp_get_max_threads() {return 1;}
int omp_get_thread_num() {return 0;}
#endif

namespace fs=std::filesystem;
using namespace std;
using Clock=chrono::steady_clock;
#ifndef HIDDEN
#define HIDDEN 128
#endif
#ifndef KING_BUCKETS
#define KING_BUCKETS 1
#endif
#ifndef CLASSIC_SKIP
#define CLASSIC_SKIP 0
#endif
// For four king buckets, use a shared component of the input gradient.
 // Training only. The saved network still needs one row per piece and side.
#ifndef SHARED_GRAD
#define SHARED_GRAD 0
#endif
constexpr int SHARED=SHARED_GRAD;
static_assert(SHARED>=0&&SHARED<=100);
constexpr int SKIP=CLASSIC_SKIP;
static_assert(SKIP>=0 && SKIP<=100);
constexpr int H=HIDDEN, K=KING_BUCKETS;
constexpr int PHASES=4, INPUT=768*K,BIAS=INPUT*H,OUTPUT=BIAS+H;
constexpr int OUT_BIAS=OUTPUT+PHASES*2*H, N=OUT_BIAS+PHASES;
constexpr float SCALE=400.f;
static_assert(endian::native==endian::little);
static_assert(K==1 || K==4);
static_assert(H%16==0 && H<=256);
static_assert(sizeof(float)==4);

struct Position {
  uint64_t occupied;
  uint8_t pieces[16];
  int16_t target,classic,material;
  uint8_t depth,flags;
};
static_assert(sizeof(Position)==32);

struct Features {
  int count=0, phase;
  int row[2][32];
  explicit Features(const Position &b) {
    uint64_t u=b.occupied;
    int king[2]={-1,-1};
    while (u) {
      if(count>=32)throw runtime_error("bad occupancy");
      int sq=countr_zero(u), piece=(b.pieces[count/2]>>(4*(count&1)))&15;
      int color=piece/6, kind=piece%6;
      if (piece>=12) throw runtime_error("bad input piece");
      if (kind==5) king[color]=sq;
      int us=b.flags&1;
      row[0][count]=((color^us)*6+kind)*64+(sq^(us*56));
      row[1][count]=((color^us^1)*6+kind)*64+(sq^((1-us)*56));
      count++;
      u&=u-1;
    }
    phase=clamp((count-2)/8,0,PHASES-1);
    for (int side=0;side<2;side++) {
      int who=side^(b.flags&1);
      int sq=king[who];
      if (sq<0) throw runtime_error("missing king");
      sq^=who*56;
      int mirror=(sq&4)?0:7;
      int bucket=K==1?0:((sq/8>=2?2:0)+((sq^mirror)%8>=6?1:0));
      for(int i=0;i<count;i++)row[side][i]=((row[side][i]^mirror)+bucket*768)*H;
    }
  }
};
using Vec=vector<float>;
struct Weights {
  Vec w=Vec(N),m=Vec(N),v=Vec(N);
  int steps=0,epoch=0;
  explicit Weights(unsigned seed) {
    mt19937 rng(seed);
    normal_distribution<float> draw(0.f,.045f);
    for (int i=0;i<BIAS;i++)w[i]=draw(rng);
    for(int i=0;i<H;i++)w[BIAS+i]=.32f+draw(rng);
    for(int p=0;p<PHASES;p++){
      int o=OUTPUT+p*2*H;
      for(int i=0;i<H;i++){
        w[o+i]=draw(rng); w[o+i+H]=-w[o+i];
      }
      w[OUT_BIAS+p]=.03f;
    }
  }
  void save(const fs::path& path,bool resume) const {
    string temp=path.string()+".tmp";
    ofstream f(temp,ios::binary);
    int32_t header[]={0x314E4653,H,K,PHASES,epoch,steps,N,(SKIP<<8)|int(resume)};
    f.write((const char*)header,sizeof(header));
    for(auto a:{&w,&m,&v}) {
      f.write((const char*)a->data(),N*sizeof(float));
      if(!resume)break;
    }
    f.close();
    if(!f)throw runtime_error("cannot save weights");
    fs::rename(temp,path);
  }
  void load(const fs::path& path){
    ifstream f(path,ios::binary);
    int32_t header[8]={};
    f.read((char*)header,sizeof(header));
    if(!f||header[0]!=0x314E4653||header[1]!=H||header[2]!=K||header[3]!=PHASES||header[6]!=N||(header[7]>>8)!=SKIP)
      throw runtime_error("incompatible weights");
    epoch=header[4];steps=(header[7]&1)?header[5]:0;
    for(auto a:{&w,&m,&v}) {
      f.read((char*)a->data(),N*sizeof(float));
      if(!(header[7]&1))break;
    }
    if(!f)throw runtime_error("truncated weights");
  }
};

static inline float probability(float value) {return 1.f/(1.f+expf(-2.2f*value));}

// Each position has two accumulators with shared weights, oriented relative
// to the moving side and its opponent. King-side file mirroring normalizes
// left and right attacks. The output has a material shortcut and four heads.
template<bool GRAD>
inline float infer(const Position& b,const float* __restrict__ w,float* __restrict__ g=nullptr) {
  Features features(b);
  alignas(64) float acc[2*H];
  for(int side=0;side<2;side++){
    float* a=acc+side*H;
    memcpy(a,w+BIAS,sizeof(float)*H);
    for(int j=0;j<features.count;j++){
      const float* f=w+features.row[side][j];
      #pragma omp simd
      for(int h=0;h<H;h++) a[h]+=f[h];
    }
  }
  int o=OUTPUT+features.phase*2*H, bias=OUT_BIAS+features.phase;
  float sum=0;
  #pragma omp simd reduction(+:sum)
  for(int i=0;i<2*H;i++){
    float x=clamp(acc[i],0.f,1.f);
    sum+=w[o+i]*x*x;
  }
  // Optionally learn the residual over a fixed part of the handcrafted
  // score. This preserves features such as mobility as an explicit prior.
  float base=b.material+((b.classic-b.material)*SKIP)/100;
  float prediction=base/SCALE+w[bias]+sum;
  if constexpr(GRAD){
    // Cross entropy on a smooth win expectation, plus a clipped error in
    // centipawns so decisive positions keep a useful gradient.
    float target=b.target/SCALE;
    float d=2.2f*(probability(prediction)-probability(target))
        +.16f*clamp(prediction-target,-.65f,.65f);
    d*=min(1.f,b.depth*.04f)*(b.flags>=2?.88f:1.f);
    g[bias]+=d;
    #pragma omp simd
    for(int i=0;i<2*H;i++){
      float x=clamp(acc[i],0.f,1.f);
      g[o+i]+=d*x*x;
      acc[i]=x<1.f?2*d*w[o+i]*x:0.f;
    }
    #pragma omp simd
    for(int i=0;i<H;i++)g[BIAS+i]+=acc[i]+acc[H+i];
    for(int side=0;side<2;side++){
      const float *a=acc+side*H;
      for(int j=0;j<features.count;j++){
        float* row=g+features.row[side][j];
        #pragma omp simd
        for(int i=0;i<H;i++)row[i]+=a[i];
      }
    }
  }
  return prediction;
}

struct Stats {
  double wdl=0,mae=0,central=0,mean=0;
  int n=0,near=0;
  void add(float pred,float target){
    double diff=probability(pred/SCALE)-probability(target/SCALE);
    wdl+=diff*diff;
    mean+=pred-target;
    mae+=abs(pred-target);
    if(abs(target)<=250) {central+=abs(pred-target);near++;}
    n++;
  }
  void print() const {
    cout<<" n="<<n<<" wdl="<<wdl/n<<" mae="<<mae/n<<" closeMAE="<<central/max(1,near)<<" bias="<<mean/n;
  }
};

vector<Position> data(const fs::path& dir,string prefix,int limit) {
  vector<fs::path> files;
  for(const auto& file:fs::directory_iterator(dir)){
    string name=file.path().filename().string();
    if (name.starts_with(prefix+"-")&&name.ends_with(".bin"))files.push_back(file.path());
  }
  sort(files.begin(),files.end());
  if (limit < 0 || int(files.size()) < limit) throw runtime_error("not enough " + prefix + " shards");
  if(limit>0)files.resize(limit);
  size_t size=0;
  for(const auto& f:files)size+=fs::file_size(f);
  if(!size||size%32)throw runtime_error("missing/malformed "+prefix+" shards");
  vector<Position> result(size/32);
  size_t offset=0;
  for(const auto& f:files){
    ifstream input(f,ios::binary);
    size_t bytes=fs::file_size(f);
    if(!input.read((char*)result.data()+offset,bytes))throw runtime_error("short shard");
    offset+=bytes;
  }
  return result;
}

int main(int argc,char**argv){
  if(argc<4){
    cerr<<"Usage: train SHARDS OUT EPOCHS [rate=0.002] [seed=1401] [resume] [maxTrainShards=0] [batch=8192] [maxValidShards=0]\n";
    return 1;
  }
  int epochs=stoi(argv[3]);
  float rate=argc>4?stof(argv[4]):.002f;
  unsigned seed=argc>5?stoul(argv[5]):1401;
  int limit=argc>7?stoi(argv[7]):0;
  int batch=argc>8?stoi(argv[8]):8192;
  int testLimit=argc>9?stoi(argv[9]):0;
  if(epochs<1||rate<=0||batch<32)return 1;
  fs::path out=argv[2];
  fs::create_directories(out);
  Weights model(seed);
  if(argc>6&&string(argv[6])!="-")model.load(argv[6]);
  vector<Position> train=data(argv[1],"train",limit), valid=data(argv[1],"valid",testLimit);
  int threads=omp_get_max_threads();
  cout<<fixed<<setprecision(7);
  cout<<"input="<<INPUT<<" hidden="<<H<<" heads="<<PHASES<<" skip="<<SKIP<<" shared="<<SHARED<<" parameters="<<N<<" train="<<train.size()<<" validation="<<valid.size()<<" batch="<<batch<<" threads="<<threads<<" seed="<<seed<<endl;
  vector<Vec> gradients(threads,Vec(N));
  vector<int> indices(train.size());
  auto validation=[&](bool baseline){
    Stats s;
    for(auto& b:valid){
      float v=baseline?b.classic:SCALE*infer<false>(b,model.w.data());
      s.add(v,b.target);
    }
    s.print();cout<<endl;
    if(!isfinite(s.wdl))throw runtime_error("invalid loss");
    return s.wdl/s.n;
  };
  cout<<"classic";validation(true);
  double best=1;
  if(model.epoch) {cout<<"initial";best=validation(false);model.save(out/"best.bin",false);}
  for(int round=0;round<epochs;round++){
    auto start=Clock::now();
    model.epoch++;
    iota(indices.begin(),indices.end(),0);
    mt19937 rng(seed+model.epoch);
    shuffle(indices.begin(),indices.end(),rng);
    float lr=rate*(.12f+.88f*(.5f+.5f*cos(float(M_PI*round/max(1,epochs-1)))));
    const int count=int(train.size());
    #pragma omp parallel
    {
      int id=omp_get_thread_num();
      Vec& grad=gradients[id];
      for(int begin=0;begin<count;begin+=batch){
        int end=min(count,begin+batch);
        fill(grad.begin(),grad.end(),0);
        #pragma omp for schedule(static)
        for(int j=begin;j<end;j++){
          infer<true>(train[indices[j]],model.w.data(),grad.data());
        }
        int step=model.steps+begin/batch+1;
        float stepSize=lr*sqrt(1.f-pow(.999f,step))/(1.f-pow(.9f,step));
        #pragma omp for schedule(static)
        for(int chunk=0;chunk<N;chunk+=256){
          int len=min(N-chunk,256);
          alignas(64) float g[256]={};
          if constexpr(K==4&&SHARED>0){
            // Couple homologous input rows without another accumulator
            // in the inference engine. Read gradients only after the
            // forward/backward barrier. Do not mix the output heads.
            if(chunk<BIAS){
              constexpr int stride=H*768;
              int offset=chunk%stride;
              for(const auto& local:gradients){
                #pragma omp simd
                for(int i=0;i<len;i++) {
                  int j=offset+i;
                  g[i]+=(local[j]+local[j+stride]+local[j+2*stride]+local[j+3*stride])*(.01f*SHARED);
                }
              }
            }
          }
          for(const auto& local:gradients){
            #pragma omp simd
            for(int i=0;i<len;i++)g[i]+=local[chunk+i];
          }
          #pragma omp simd
          for(int i=0;i<len;i++){
            int j=chunk+i;
            float delta=g[i]/(end-begin);
            float m=model.m[j]=model.m[j]*.9f+.1f*delta;
            float v=model.v[j]=model.v[j]*.999f+.001f*delta*delta;
            float x=model.w[j];
            float updated=x-stepSize*m/(sqrtf(v)+1e-8f)-lr*.002f*x;
            model.w[j]=clamp(updated,-1.5f,1.5f);
          }
        }
      }
    }
    model.steps+=(count+batch-1)/batch;
    cout<<"epoch="<<model.epoch<<" rate="<<lr<<" seconds="<<chrono::duration<double>(Clock::now()-start).count();
    double loss=validation(false);
    if(loss<best){best=loss;model.save(out/"best.bin",false);}
    if(round%5==0||round+1==epochs)model.save(out/("net-"+to_string(model.epoch)+".bin"),false);
    model.save(out/"resume.bin",true);
  }
}
