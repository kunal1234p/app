import { useState, useEffect } from "react";
import "@/App.css";
import axios from "axios";
import { AlertCircle, CheckCircle, XCircle, Clock, Send, TrendingUp, Shield, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function App() {
  const [activeTab, setActiveTab] = useState("submit");
  const [claimText, setClaimText] = useState("");
  const [claimUrl, setClaimUrl] = useState("");
  const [claimContext, setClaimContext] = useState("");
  const [claims, setClaims] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState(null);

  useEffect(() => {
    fetchClaims();
    fetchStats();
  }, []);

  const fetchClaims = async () => {
    try {
      const response = await axios.get(`${API}/claims`);
      setClaims(response.data);
    } catch (error) {
      console.error("Error fetching claims:", error);
    }
  };

  const fetchStats = async () => {
    try {
      const response = await axios.get(`${API}/stats`);
      setStats(response.data);
    } catch (error) {
      console.error("Error fetching stats:", error);
    }
  };

  const submitClaim = async () => {
    if (!claimText.trim()) {
      toast.error("Please enter a claim to verify");
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API}/claims`, {
        text: claimText,
        url: claimUrl || null,
        context: claimContext || null,
      });
      toast.success("Claim submitted successfully!");
      setClaimText("");
      setClaimUrl("");
      setClaimContext("");
      fetchClaims();
      fetchStats();
      setActiveTab("dashboard");
    } catch (error) {
      toast.error("Failed to submit claim");
      console.error(error);
    }
    setLoading(false);
  };

  const analyzeClaim = async (claimId) => {
    setLoading(true);
    try {
      await axios.post(`${API}/claims/${claimId}/analyze`);
      toast.success("Analysis completed!");
      fetchClaims();
      fetchStats();
    } catch (error) {
      toast.error("Analysis failed");
      console.error(error);
    }
    setLoading(false);
  };

  const getStatusBadge = (status) => {
    const statusConfig = {
      verified: { icon: CheckCircle, color: "bg-emerald-500", text: "Verified" },
      false: { icon: XCircle, color: "bg-red-500", text: "False" },
      misleading: { icon: AlertCircle, color: "bg-amber-500", text: "Misleading" },
      pending: { icon: Clock, color: "bg-slate-400", text: "Pending" },
      analyzing: { icon: Search, color: "bg-blue-500", text: "Analyzing" },
    };

    const config = statusConfig[status] || statusConfig.pending;
    const Icon = config.icon;

    return (
      <Badge className={`${config.color} text-white hover:${config.color}`}>
        <Icon className="w-3 h-3 mr-1" />
        {config.text}
      </Badge>
    );
  };

  const getCredibilityColor = (score) => {
    if (score >= 70) return "text-emerald-600";
    if (score >= 40) return "text-amber-600";
    return "text-red-600";
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-teal-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-slate-200 sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-teal-500 rounded-lg flex items-center justify-center">
                <Shield className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
                  TruthGuard
                </h1>
                <p className="text-xs text-slate-600">AI-Powered Misinformation Detection</p>
              </div>
            </div>
            {stats && (
              <div className="hidden md:flex gap-6">
                <div className="text-center">
                  <div className="text-2xl font-bold text-slate-900">{stats.total_claims}</div>
                  <div className="text-xs text-slate-600">Total Claims</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-emerald-600">{stats.verified}</div>
                  <div className="text-xs text-slate-600">Verified</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-red-600">{stats.false}</div>
                  <div className="text-xs text-slate-600">False</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full max-w-md mx-auto grid-cols-2 mb-8">
            <TabsTrigger value="submit" data-testid="submit-tab">Submit Claim</TabsTrigger>
            <TabsTrigger value="dashboard" data-testid="dashboard-tab">Dashboard</TabsTrigger>
          </TabsList>

          {/* Submit Tab */}
          <TabsContent value="submit" className="space-y-6">
            <div className="max-w-3xl mx-auto">
              <Card className="border-slate-200 shadow-lg">
                <CardHeader>
                  <CardTitle className="text-2xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Submit a Claim for Verification</CardTitle>
                  <CardDescription>Enter the claim you want to verify and our AI will analyze it for misinformation</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-slate-700 mb-2 block">Claim Text *</label>
                    <Textarea
                      data-testid="claim-text-input"
                      placeholder="Enter the claim you want to verify..."
                      value={claimText}
                      onChange={(e) => setClaimText(e.target.value)}
                      rows={4}
                      className="resize-none"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 mb-2 block">Source URL (Optional)</label>
                    <Input
                      data-testid="claim-url-input"
                      type="url"
                      placeholder="https://example.com/article"
                      value={claimUrl}
                      onChange={(e) => setClaimUrl(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 mb-2 block">Additional Context (Optional)</label>
                    <Textarea
                      data-testid="claim-context-input"
                      placeholder="Provide any additional context about this claim..."
                      value={claimContext}
                      onChange={(e) => setClaimContext(e.target.value)}
                      rows={3}
                      className="resize-none"
                    />
                  </div>
                  <Button
                    data-testid="submit-claim-button"
                    onClick={submitClaim}
                    disabled={loading}
                    className="w-full bg-gradient-to-r from-blue-500 to-teal-500 hover:from-blue-600 hover:to-teal-600 text-white"
                  >
                    {loading ? (
                      "Submitting..."
                    ) : (
                      <>
                        <Send className="w-4 h-4 mr-2" />
                        Submit for Verification
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Dashboard Tab */}
          <TabsContent value="dashboard" className="space-y-6">
            <div className="grid gap-6">
              {claims.length === 0 ? (
                <Card className="border-slate-200 shadow-lg">
                  <CardContent className="py-12 text-center">
                    <Shield className="w-16 h-16 mx-auto text-slate-300 mb-4" />
                    <h3 className="text-lg font-semibold text-slate-900 mb-2">No Claims Yet</h3>
                    <p className="text-slate-600 mb-4">Submit your first claim to get started with verification</p>
                    <Button
                      onClick={() => setActiveTab("submit")}
                      className="bg-gradient-to-r from-blue-500 to-teal-500 hover:from-blue-600 hover:to-teal-600 text-white"
                    >
                      Submit a Claim
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                claims.map((claim) => (
                  <Card key={claim.id} className="border-slate-200 shadow-lg hover:shadow-xl transition-shadow" data-testid={`claim-card-${claim.id}`}>
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            {getStatusBadge(claim.status)}
                            {claim.credibility_score !== null && (
                              <span className={`text-sm font-semibold ${getCredibilityColor(claim.credibility_score)}`}>
                                Score: {claim.credibility_score}/100
                              </span>
                            )}
                          </div>
                          <CardTitle className="text-lg mb-2">{claim.text}</CardTitle>
                          <CardDescription className="text-xs">
                            Submitted {new Date(claim.timestamp).toLocaleString()}
                          </CardDescription>
                        </div>
                        {claim.status === "pending" && (
                          <Button
                            data-testid={`analyze-button-${claim.id}`}
                            onClick={() => analyzeClaim(claim.id)}
                            disabled={loading}
                            size="sm"
                            className="bg-blue-500 hover:bg-blue-600 text-white"
                          >
                            <Search className="w-4 h-4 mr-1" />
                            Analyze
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    {claim.explanation && (
                      <CardContent className="space-y-4">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900 mb-2">Analysis</h4>
                          <p className="text-sm text-slate-700">{claim.explanation}</p>
                        </div>
                        {claim.corrections && (
                          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                            <h4 className="text-sm font-semibold text-amber-900 mb-2">Corrections</h4>
                            <p className="text-sm text-amber-800">{claim.corrections}</p>
                          </div>
                        )}
                        {claim.sources && claim.sources.length > 0 && (
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900 mb-2">Sources</h4>
                            <div className="space-y-2">
                              {claim.sources.map((source, idx) => (
                                <a
                                  key={idx}
                                  href={source.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
                                >
                                  <div className="text-sm font-medium text-blue-600">{source.title}</div>
                                  <div className="text-xs text-slate-600">{source.snippet}</div>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </CardContent>
                    )}
                  </Card>
                ))
              )}
            </div>
          </TabsContent>
        </Tabs>
      </main>

      {/* Footer */}
      <footer className="mt-16 py-6 border-t border-slate-200 bg-white/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 text-center text-sm text-slate-600">
          <p>TruthGuard - Protecting truth in times of crisis</p>
        </div>
      </footer>
    </div>
  );
}

export default App;