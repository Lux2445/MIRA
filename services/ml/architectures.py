import torch
import torch.nn.functional as F
from torch import nn


class ResidualTemporalBlock(nn.Module):
    def __init__(self, dilation, channels=128):
        super().__init__()
        self.layers = nn.Sequential(
            nn.Conv1d(channels, channels, 5, padding=2 * dilation, dilation=dilation),
            nn.BatchNorm1d(channels),
            nn.GELU(),
            nn.Dropout(0.25),
            nn.Conv1d(channels, channels, 1),
            nn.BatchNorm1d(channels),
        )

    def forward(self, x):
        return torch.nn.functional.gelu(x + self.layers(x))


class TemporalModel(nn.Module):
    def __init__(self, classes, architecture="gru", features=328):
        super().__init__()
        self.architecture = architecture
        if architecture == "hybrid-tcn-gru":
            channels = 128
            self.project = nn.Sequential(nn.Linear(features, channels), nn.LayerNorm(channels), nn.GELU(), nn.Dropout(.2))
            self.encoder = nn.Sequential(*(ResidualTemporalBlock(d, channels) for d in (1, 2, 4)))
            self.recurrent = nn.GRU(channels, 96, batch_first=True, bidirectional=True)
            self.attn = nn.Linear(192, 1)
            self.head = nn.Sequential(nn.Dropout(.4), nn.Linear(384, classes))
            return
        if architecture == "res-tcn":
            self.project = nn.Sequential(
                nn.Linear(features, 128), nn.LayerNorm(128), nn.GELU(), nn.Dropout(0.2)
            )
            self.encoder = nn.Sequential(*(ResidualTemporalBlock(d) for d in (1, 2, 4, 8)))
            self.head = nn.Sequential(nn.Dropout(0.4), nn.Linear(256, classes))
            return
        if architecture == "res-tcn-wide":
            channels = 192
            self.channels = channels
            self.project = nn.Sequential(
                nn.Linear(features, channels), nn.LayerNorm(channels), nn.GELU(), nn.Dropout(0.2)
            )
            self.encoder = nn.Sequential(*(ResidualTemporalBlock(d, channels) for d in (1, 2, 4, 8)))
            self.attn = nn.Linear(channels, 1)
            self.head = nn.Sequential(nn.Dropout(0.4), nn.Linear(channels, classes))
            return
        self.project = nn.Sequential(
            nn.Linear(features, 96), nn.LayerNorm(96), nn.GELU(), nn.Dropout(0.2)
        )
        if architecture == "tcn":
            self.encoder = nn.Sequential(
                nn.Conv1d(96, 96, 5, padding=2),
                nn.GELU(),
                nn.Conv1d(96, 96, 5, padding=4, dilation=2),
                nn.GELU(),
            )
        elif architecture == "lstm":
            self.encoder = nn.LSTM(96, 64, batch_first=True, bidirectional=True)
        else:
            self.encoder = nn.GRU(96, 64, batch_first=True, bidirectional=True)
        self.head = nn.Linear(96 if architecture == "tcn" else 128, classes)

    def forward(self, x):
        x = self.project(x)
        if self.architecture == "hybrid-tcn-gru":
            x = self.encoder(x.transpose(1, 2)).transpose(1, 2)
            x = self.recurrent(x)[0]
            pooled = (x * torch.softmax(self.attn(x), dim=1)).sum(1)
            return self.head(torch.cat([pooled, x.amax(1)], dim=1))
        if self.architecture == "res-tcn":
            x = self.encoder(x.transpose(1, 2))
            return self.head(torch.cat([x.mean(-1), x.amax(-1)], dim=1))
        if self.architecture == "res-tcn-wide":
            x = self.encoder(x.transpose(1, 2)).transpose(1, 2)
            w = torch.softmax(self.attn(x), dim=1)
            x = (x * w).sum(dim=1)
            return self.head(x)
        if self.architecture == "tcn":
            x = self.encoder(x.transpose(1, 2)).mean(-1)
        else:
            x = self.encoder(x)[0].mean(1)
        return self.head(x)
